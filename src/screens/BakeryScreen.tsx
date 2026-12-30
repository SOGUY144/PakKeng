import { useEffect, useMemo, useRef, useState } from "react";
import { CakeArt, ToppingArt } from "../components/Art";
import { FriendPicture } from "../components/CallParts";
import { GameScene, type PadButton } from "../components/GameScene";
import { PickScene } from "../components/PickScene";
import { CALL_WORDS, type FriendId } from "../data/callWords";
import { promptFor } from "../data/plan";
import { finishRound } from "../data/rounds";
import { outfitOf, rewardsOf } from "../data/rewards";
import { useActiveChild } from "../data/store";
import { useReducedMotion } from "../lib/hooks";
import { motionReduced } from "../lib/motion";
import { navigate } from "../lib/router";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { playSuccessChime, stopSfx } from "../lib/sfx";
import { showToast } from "../lib/toast";
import { BakeryShop, CARRIER, ORDER_SIZE, TOPPINGS, bakeryItems, type BakeryLevel, type ToppingId } from "../logic/bakery";
import type { CallIssue } from "../logic/call";
import { bakeryCue } from "../logic/hapticCues";
import { signalKind } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { callStatusLine, type Line } from "./callStatus";
import { playCue } from "./hapticCue";
import { callMoment, lastTry } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";
import "../styles/bakery.css";

const BAKERY_ISSUE: Record<CallIssue, string> = {
  quiet: "พูดด้วยเสียงปกติอีกครั้งนะ",
  loud: "พูดเสียงสบาย ๆ อีกครั้งนะ",
  lost: "สัญญาณหลุดไปแป๊บหนึ่ง พูดใหม่ได้เลย",
  channel: "รอผู้ใหญ่ช่วยดูไมค์แป๊บหนึ่ง",
};

const LEVELS: { id: BakeryLevel; name: string; note: string; sample: ToppingId[] }[] = [
  { id: "word", name: "คำเดียว", note: "พูดทีละคำ", sample: ["strawberry", "cream"] },
  { id: "phrase", name: "พูดเป็นวลี", note: `พูด “${CARRIER} …”`, sample: ["cherry", "cream", "candy"] },
];

const TOPPING_NAME: Record<ToppingId, string> = {
  strawberry: "สตรอว์เบอร์รี",
  cherry: "เชอร์รี",
  sprinkles: "เม็ดสี",
  cream: "วิปครีม",
  candy: "ลูกอม",
};

/** The animal friends who come to the counter, in order (pictures from the 3D models, the name if they cannot load). */
const CUSTOMERS: FriendId[] = ["dog", "crab", "bird", "turtle", "fish"];
const CUSTOMERS_KEY = CUSTOMERS.join(",");
const friendName = (id: FriendId) => CALL_WORDS.find((w) => w.id === id)?.word ?? "";

function LevelPicker({ onPick }: { onPick: (id: BakeryLevel) => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const species = rewardsOf(db, child.id).species;
  return (
    <PickScene
      title="ทำขนมให้เพื่อน"
      ask="วันนี้ทำขนมแบบไหน"
      how="เพื่อนสัตว์มาสั่งเค้ก พูดแล้วหน้าขนมจะตกลงบนเค้ก"
      choices={LEVELS.map((l) => ({ id: l.id, name: l.name, sub: l.note, aria: `${l.name} ${l.note} เค้กละ ${ORDER_SIZE[l.id]} ชิ้น`, art: <CakeArt toppings={l.sample} slots={l.sample.length} size={120} /> }))}
      onPick={onPick}
      threshold={child.plan.oralThreshold}
      world={{ game: "bakery", species, outfit: outfitOf(db, child, signalKind()) }}
    />
  );
}

/** Where topping `i` of `n` sits on the cake (percent of the cake picture's width) — the same spacing as CakeArt. */
function toppingLeft(i: number, n: number): number {
  const gap = n >= 5 ? 18 : 22;
  return ((60 + (i - (n - 1) / 2) * gap) / 120) * 100;
}

/** The friend's order over the counter: one slot per topping, filled as each one lands (the same over the 2D and 3D shop). */
function OrderBubble({ shop }: { shop: BakeryShop }) {
  if (shop.done) return null;
  const eating = shop.phase === "eat";
  return (
    <div className="shop2d__order" aria-hidden="true">
      {Array.from({ length: shop.orderSize }, (_, i) => (
        <span key={i} className={`shop2d__slot${i < shop.placed ? " is-full" : i === shop.placed && !eating ? " is-next" : ""}`}>
          {i < shop.placed ? <ToppingArt id={shop.cake[i]} size={30} /> : null}
        </span>
      ))}
    </div>
  );
}

/** The shop: the friend at the counter on the right, the cake on the left; a topping falls on each usable word. */
function Shop2D({ shop }: { shop: BakeryShop }) {
  const who = CUSTOMERS[Math.min(shop.customer, shop.customers - 1) % CUSTOMERS.length];
  const dropping = shop.phase === "drop";
  const eating = shop.phase === "eat";
  const onCake = shop.cake.slice(0, shop.placed);
  const falling = dropping ? shop.cake[shop.placed] : null;
  const k = shop.dropK;
  const fallTop = -120 + 162 * k * k;
  return (
    <div className={`stage2d shop2d${eating ? " is-eating" : ""}`}>
      <div className="shop2d__awning" aria-hidden="true" />
      <div className="shop2d__shelf" aria-hidden="true">
        <span className="shop2d__jar" />
        <span className="shop2d__jar shop2d__jar--b" />
        <span className="shop2d__jar shop2d__jar--c" />
      </div>
      {shop.done ? null : (
        <div key={shop.customer} className={`shop2d__customer${eating ? " is-munch" : ""}`} aria-hidden="true">
          <FriendPicture id={who} word={friendName(who)} />
          {eating ? (
            <span className="shop2d__hearts">
              <span />
              <span />
              <span />
            </span>
          ) : null}
        </div>
      )}
      <div className="shop2d__counter" aria-hidden="true" />
      {shop.done ? null : (
        <div
          key={`cake-${shop.customer}`}
          className="shop2d__cake"
          style={eating ? { transform: `translateX(${70 * shop.eatK}%) scale(${1 - 0.75 * shop.eatK})`, opacity: 1 - 0.6 * shop.eatK } : undefined}
          aria-hidden="true"
        >
          <CakeArt toppings={onCake} slots={shop.orderSize} size={200} />
          {falling ? (
            // a cake-size track moved by transform (no layout per frame); the topping sits at its top-left corner
            <span className="shop2d__fall-track" style={{ transform: `translate(${toppingLeft(shop.placed, shop.orderSize)}%, ${fallTop}%)` }}>
              <span className="shop2d__falling">
                <ToppingArt id={falling} size={60} />
              </span>
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ShopRound({ level, onPlayAgain }: { level: BakeryLevel; onPlayAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  const startedAt = useRef(new Date().toISOString());
  const [adultModel, setAdultModel] = useState(false);
  const [, setVoices] = useState(0);
  // word level follows the teacher's level (e.g. a long vowel at level 1); phrase level is its own step ("ใส่ …")
  const items = useMemo(() => bakeryItems(level === "word" ? plan.words.map((w) => promptFor(w, plan.level)) : plan.words, level), [plan.words, plan.level, level]);

  useEffect(() => subscribeVoices(() => setVoices((v) => v + 1)), []);
  useEffect(
    () => () => {
      stopExample();
      stopSfx();
    },
    [],
  );

  const rt = useGameRuntime(
    () => new BakeryShop(items, level, plan.oralThreshold, { eatMs: motionReduced() ? 1100 : undefined }),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      for (const e of events) {
        // the chime plays while the friend eats (the game is not listening then) and stops before it listens again
        if (e.type === "eat") playSuccessChime();
        else if (e.type === "ready" || e.type === "finish") stopSfx();
        playCue(bakeryCue(e, round), frame, (t) => game.call.holdUntil(t));
      }
      return events.some((e) => e.type === "finish");
    },
  );

  const settleAudio = () => {
    stopExample();
    setAdultModel(false);
  };

  const restart = () => {
    settleAudio();
    startedAt.current = new Date().toISOString();
    rt.restart();
  };

  const source = useSourceGuard(restart);

  // the round re-renders every frame: read the character and its clothes once per data change
  const look = useMemo(() => ({ outfit: outfitOf(db, child, source), species: rewardsOf(db, child.id).species }), [db, child, source]);

  const { game, frame } = rt;
  const s = game.call.state;
  const stat = s.words[Math.min(s.index, s.words.length - 1)];
  const kind = exampleKind(stat.word);
  const playing = s.phase === "playing";
  const adultModelling = adultModel && playing && s.playKind === "model";
  const frozen = !frame.valid && !playing && !game.busy;
  const who = CUSTOMERS[Math.min(game.customer, game.customers - 1) % CUSTOMERS.length];
  const name = friendName(who);

  let line: Line = callStatusLine(s, frame, adultModelling, kind, "", BAKERY_ISSUE);
  if (game.done) line = { tone: "done", icon: "star", text: game.stars > 0 ? `เพื่อนอิ่ม ${game.stars} ตัว!` : "ปิดร้านแล้ว" };
  else if (game.phase === "drop") line = { tone: "heard", icon: "check", text: `ใส่${TOPPING_NAME[game.cake[game.placed] ?? game.next]}แล้ว!`, sub: "ระหว่างนี้เกมยังไม่ฟัง" };
  else if (game.phase === "eat") line = { tone: "done", icon: "star", text: `${name}กำลังกิน อร่อยจัง!`, sub: "ระหว่างนี้เกมยังไม่ฟัง" };
  else if (line.text === "พูดได้เลย") line = { ...line, sub: `พูดแล้ว${TOPPING_NAME[game.next]}ตกลงบนเค้ก` };

  useEffect(() => {
    if (rt.paused !== null) {
      stopExample();
      stopSfx();
    }
  }, [rt.paused]);

  const listen = () => {
    const g = rt.gameRef.current;
    if (!g || g.done || g.busy) return;
    g.call.listenStart("model");
    if (kind === "none") {
      setAdultModel(true);
      return;
    }
    setAdultModel(false);
    void playExample(stat.word).then((r) => {
      if (rt.gameRef.current !== g) return;
      if (r === "ended") g.call.listenEnd(performance.now());
      else if (r === "error") setAdultModel(true);
    });
  };

  const adultDone = () => {
    setAdultModel(false);
    rt.gameRef.current?.call.listenEnd(performance.now());
  };

  const retry = () => {
    settleAudio();
    rt.gameRef.current?.call.retry();
  };

  const skip = () => {
    settleAudio();
    if (rt.gameRef.current?.skip().some((e) => e.type === "finish")) rt.end();
  };

  // no buzz here: the game may be listening while the child picks (a vibration must never reach the mics)
  const choose = (t: ToppingId) => {
    rt.gameRef.current?.choose(t);
  };

  const save = (endedEarly: boolean, then: "result" | "again") => {
    const g = game;
    if (g.attempts.length === 0 && g.stars === 0) {
      showToast("ยังไม่ได้ลองพูดในรอบนี้ จึงยังไม่ได้บันทึก");
      if (then === "again") onPlayAgain();
      else navigate("home");
      return;
    }
    finishRound({
      child,
      game: "bakery",
      source,
      startedAt: startedAt.current,
      practiceMs: g.call.state.practiceMs,
      attempts: g.attempts,
      stars: g.stars,
      // every topping that landed was one usable word
      bakery: { served: g.stars, customers: g.customers, toppings: g.attempts.length, level },
      choice: { kind: "mode", id: level, label: LEVELS.find((l) => l.id === level)?.name ?? "" },
      endedEarly,
    });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกแบบทำขนมใหม่ได้เลย");
      onPlayAgain();
    } else navigate("result");
  };

  const finishEarly = () => {
    rt.gameRef.current?.finish();
    save(true, "result");
  };

  const is3d = mode.kind === "3d";
  const primary: PadButton | null = adultModelling
    ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
    : null;
  const busy = game.done || game.busy;
  const target = { kind: "oral" as const, threshold: plan.oralThreshold };
  const moment = callMoment({ s, status: frame.status, valid: frame.valid, line, word: stat.word, kind, adultModelling, busy: game.phase === "drop", good: game.done || game.phase === "eat" });

  return (
    <GameScene
      title="ทำขนมให้เพื่อน"
      stageClass="stage--bakery"
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <World3D
            kind="bakery"
            customers={CUSTOMERS_KEY}
            tier={mode.tier}
            active={rt.paused === null}
            reduced={reduced}
            gameRef={rt.gameRef}
            frameRef={rt.frameRef}
            outfit={look.outfit}
            species={look.species}
          />
        ) : null
      }
      over={
        <>
          {is3d ? null : <Shop2D shop={game} />}
          <OrderBubble shop={game} />
          {game.done ? null : (
            <div className="shop-tray" role="group" aria-label="เลือกหน้าขนมชิ้นต่อไป">
              <span className="shop-tray__label" aria-hidden="true">
                เลือกหน้าขนม
              </span>
              {TOPPINGS.map((t) => (
                // never disabled: focus stays on the tray between toppings (a pick while one falls applies to the next)
                <button key={t} type="button" aria-pressed={game.next === t} aria-label={TOPPING_NAME[t]} className={`shop-tray__item${game.next === t ? " is-chosen" : ""}`} onClick={() => choose(t)}>
                  <ToppingArt id={t} size={38} />
                </button>
              ))}
            </div>
          )}
        </>
      }
      moment={moment}
      count={`เพื่อนที่ ${Math.min(game.customer, game.customers - 1) + 1}`}
      countLabel={`เพื่อนอิ่ม ${game.stars} จาก ${game.customers} ตัว`}
      steps={game.results.map((r, i) => ({
        state: r === "served" ? "done" : r === "skip" ? "skip" : i === game.customer && !game.done ? "now" : "next",
        label: `${friendName(CUSTOMERS[i % CUSTOMERS.length])} ${r === "served" ? "อิ่มแล้ว" : r === "skip" ? "ข้ามไป" : "ยังไม่ได้กิน"}`,
      }))}
      listen={{ label: stat.listens > 0 ? "ฟังอีกครั้ง" : "ฟังคำ", icon: "speaker", onClick: listen, disabled: busy || playing }}
      main={primary}
      skip={{ label: "ข้าม", icon: "skip", onClick: skip, disabled: busy }}
      rt={rt}
      onRetry={busy ? null : retry}
      onRestart={restart}
      onFinish={finishEarly}
      onHome={() => navigate("home")}
      source={source}
      adult={{
        target,
        issue: s.issue,
        last: lastTry(game.attempts, target),
        facts: [
          ["ลองพูดที่สัญญาณใช้ได้", `${game.attempts.length} ครั้ง`],
          ["ถึงเกณฑ์ออกปากตามแผน", `${game.attempts.filter((a) => a.passed).length} ครั้ง`],
        ],
        notes: <p className="check-sheet__why">
          ทุกครั้งที่ตรวจพบการลองพูดที่สัญญาณใช้ได้ หน้าขนมตกหนึ่งชิ้น เกมไม่ตัดสินเสียงในฉาก ประวัติบันทึกว่าครั้งไหนออกปากอย่างน้อย {plan.oralThreshold}% ไว้ให้ผู้ใหญ่ดูเท่านั้น
          {level === "phrase" ? ` วลี “${CARRIER} …” เป็นขั้นต่อจากคำเดียว` : ""} เครื่องไม่รู้ว่าพูดคำถูกหรือไม่ และหน้าขนมไม่ขึ้นกับความดัง
        </p>,
      }}
      done={{
        pic: <CakeArt toppings={["strawberry", "cream", "cherry", "candy", "sprinkles"]} size={150} />,
        title: game.stars > 0 ? `เพื่อนอิ่ม ${game.stars} ตัว!` : "ปิดร้านแล้ว",
        text: game.stars >= game.customers ? "ทำเค้กให้เพื่อนครบทุกตัวแล้ว" : "ปิดร้านแล้ว รอบหน้ามาทำขนมกันอีกนะ",
        stars: game.stars,
        actions: [
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => save(false, "result") },
          { label: "ทำขนมอีกรอบ", icon: "refresh", onClick: () => save(false, "again") },
        ],
      }}
    />
  );
}

export function BakeryScreen() {
  const [level, setLevel] = useState<BakeryLevel | null>(null);
  const [round, setRound] = useState(0);
  if (level === null) {
    return (
      <LevelPicker
        onPick={(id) => {
          setLevel(id);
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return <ShopRound key={round} level={level} onPlayAgain={() => setLevel(null)} />;
}
