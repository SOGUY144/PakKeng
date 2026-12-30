import { useEffect, useMemo, useRef, useState } from "react";
import { FriendPicture } from "../components/CallParts";
import { GameScene, type PadButton } from "../components/GameScene";
import { SpeciesArt } from "../components/IslandArt";
import { RenderImg } from "../components/RenderImg";
import { PickScene } from "../components/PickScene";
import { promptFor } from "../data/plan";
import { outfitOf, rewardsOf } from "../data/rewards";
import { finishRound } from "../data/rounds";
import type { AvatarSpecies } from "../data/schema";
import { useActiveChild } from "../data/store";
import { BRANCH_END, CARGOS, cargoById, JUNCTION, stopSpot, type Cargo, type CargoId } from "../data/trainCargo";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playSuccessChime, stopSfx } from "../lib/sfx";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { showToast } from "../lib/toast";
import type { CallIssue, CallItem } from "../logic/call";
import { trainCue } from "../logic/hapticCues";
import { TRAIN_LEGS, TrainTrip, trainView, type TrainView } from "../logic/train";
import { signalKind } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { callStatusLine, type Line } from "./callStatus";
import { playCue } from "./hapticCue";
import { callMoment, lastTry } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";
import "../styles/runner.css";
import "../styles/train.css";

const TRAIN_ISSUE: Record<CallIssue, string> = {
  quiet: "พูดด้วยเสียงปกติอีกครั้งนะ",
  loud: "พูดเสียงสบาย ๆ อีกครั้งนะ",
  lost: "สัญญาณหลุดไปแป๊บหนึ่ง พูดใหม่ได้เลย",
  channel: "รอผู้ใหญ่ช่วยดูไมค์แป๊บหนึ่ง",
};

/** Map the track layout (stopSpot, the same as the 3D scene) onto the 2D stage, in percent: depot at the bottom, the
 *  receiver's station low enough to stay clear of the top bar. */
function spot2d(x: number, z: number): { left: number; bottom: number } {
  return { left: 50 + x * 12, bottom: 6 + (-z / 14) * 62 };
}

/** A light 2D picture of one delivery (the picker's stand-in while its still loads or when it cannot load). */
function CargoArt({ cargo, size = 120 }: { cargo: Cargo; size?: number }) {
  const pts = [0, 1, 2, 3, 4].map((s) => stopSpot(cargo.id, s)).map((p) => ({ x: 60 + p.x * 16, y: 112 - (-p.z / 14) * 92 }));
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="14" fill="#e9f3d6" />
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#9a8fae" strokeWidth="4" strokeLinejoin="round" />
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#f3e3c2" strokeWidth="1.5" strokeDasharray="2 3" />
      {pts.slice(1, 4).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#b9a6f2" strokeWidth="2" />
      ))}
      <circle cx={pts[4].x} cy={pts[4].y} r="9" fill={cargo.id === "melon" ? "#f6e3b4" : "#a8e3c8"} stroke="#6b4a1f" strokeWidth="2" />
      <rect x={pts[0].x - 9} y={pts[0].y - 14} width="18" height="12" rx="3" fill="#f06c8a" stroke="#c94a6b" strokeWidth="2" />
      <circle cx={pts[0].x} cy={pts[0].y - 18} r="4" fill={cargo.id === "melon" ? "#5fa955" : "#ff9cbc"} />
    </svg>
  );
}

/** What to deliver: it decides who receives it and which way the switch sends the train. */
function CargoPicker({ onPick }: { onPick: (id: CargoId) => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const species = rewardsOf(db, child.id).species;
  return (
    <PickScene
      title="ส่งของด้วยรถไฟ"
      ask="วันนี้จะส่งอะไร"
      how="แตะของที่อยากส่ง พูดแล้วรถไฟจะวิ่ง"
      choices={CARGOS.map((c) => ({ id: c.id, name: c.name, sub: `ส่งให้${c.receiverName}`, aria: `ส่ง${c.name}ให้${c.receiverName}ที่${c.station} รถไฟวิ่ง ${TRAIN_LEGS} ช่วง`, art: <RenderImg name={`train-${c.id}-${species}`} fallback={<CargoArt cargo={c} size={96} />} /> }))}
      onPick={onPick}
      threshold={child.plan.oralThreshold}
      world={{ game: "train", species, outfit: outfitOf(db, child, signalKind()) }}
    />
  );
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

/**
 * 2D fallback: the same line seen from above (stopSpot, the same layout as the 3D scene) — the train moves one stop per
 * usable word, coasts on a skip, the switch turns to the receiver's branch. Reads the same view of the same game, so
 * switching between 3D and 2D mid-round changes nothing.
 */
function Train2D({ view, cargo, species, reduced }: { view: TrainView; cargo: Cargo; species: AvatarSpecies; reduced: boolean }) {
  const pts = [0, 1, 2, 3, 4].map((s) => stopSpot(cargo.id, s));
  const other = BRANCH_END[cargo.branch === "left" ? "right" : "left"];
  const a = spot2d(pts[view.from].x, pts[view.from].z);
  const b = spot2d(pts[view.to].x, pts[view.to].z);
  const k = view.moving ? (reduced ? view.k : view.k * view.k * (3 - 2 * view.k)) : 0;
  const left = a.left + (b.left - a.left) * k;
  const bottom = a.bottom + (b.bottom - a.bottom) * k;
  const line = (p: { x: number; z: number }[]) =>
    p
      .map((q) => spot2d(q.x, q.z))
      .map((q) => `${q.left},${100 - q.bottom}`)
      .join(" ");
  const lastLeg = view.from >= TRAIN_LEGS - 1 && (view.moving !== null || view.delivered);
  return (
    <div className={`stage2d train2d${view.moving === "coast" ? " is-coasting" : ""}`}>
      <svg className="train2d__track" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={line([JUNCTION, other])} className="train2d__rail train2d__rail--other" />
        <polyline points={line(pts)} className="train2d__rail" />
      </svg>
      {pts.slice(1, TRAIN_LEGS).map((p, i) => {
        const q = spot2d(p.x, p.z);
        const up = view.results[i] === "ride" && i + 1 <= view.from;
        return (
          <span key={i} className={`train2d__stop${up ? " is-up" : ""}`} style={{ left: pct(q.left), bottom: pct(q.bottom) }} aria-hidden="true" />
        );
      })}
      <span className={`train2d__switch${lastLeg ? ` is-${cargo.branch}` : ""}`} style={{ left: pct(spot2d(JUNCTION.x, JUNCTION.z).left + 6), bottom: pct(spot2d(JUNCTION.x, JUNCTION.z).bottom) }} aria-hidden="true" />
      <span
        className="train2d__receiver"
        style={{ left: pct(spot2d(pts[4].x, pts[4].z).left + Math.sign(pts[4].x) * 9), bottom: pct(spot2d(pts[4].x, pts[4].z).bottom - 4) }}
        aria-hidden="true"
      >
        <FriendPicture id={cargo.receiver} word={cargo.receiverName} />
      </span>
      <span className={`train2d__train${view.moving ? " is-moving" : ""}`} style={{ left: pct(left), bottom: pct(bottom) }} aria-hidden="true">
        <span className="train2d__loco" />
        <span className={`train2d__cargo train2d__cargo--${cargo.id}${view.delivered ? " is-delivered" : ""}`} />
        <span className="train2d__driver">
          <SpeciesArt id={species} size={28} />
        </span>
      </span>
    </div>
  );
}

function TrainRound({ cargo, onPlayAgain }: { cargo: Cargo; onPlayAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  const startedAt = useRef(new Date().toISOString());
  const [adultModel, setAdultModel] = useState(false);
  const [, setVoices] = useState(0);
  const items = useMemo<CallItem[]>(() => {
    const prompts = (plan.words.length ? plan.words : ["ปา"]).map((w) => promptFor(w, plan.level));
    return Array.from({ length: TRAIN_LEGS }, (_, k) => ({ id: String(k), word: prompts[k % prompts.length], resonance: "oral" }));
  }, [plan.words, plan.level]);

  useEffect(() => subscribeVoices(() => setVoices((n) => n + 1)), []);
  useEffect(
    () => () => {
      stopExample();
      stopSfx();
    },
    [],
  );

  const rt = useGameRuntime(
    () => new TrainTrip(items, plan.oralThreshold),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      for (const e of events) {
        // sound only while the game is not listening (pulling in); silenced before it listens again
        if (e.type === "arrive") playSuccessChime();
        else if (e.type === "ready" || e.type === "finish") stopSfx();
        // optional vibration: one per leg ridden by voice, when the train pulls in (the delivery is the reward); then the re-arm guard
        playCue(trainCue(e, round), frame, (t) => game.call.holdUntil(t));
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

  // one round = one signal source: switching demo ↔ device mid-round starts the round again (nothing carries over)
  const source = useSourceGuard(restart);

  // the round re-renders every frame: read the character and clothes once per data change
  const look = useMemo(() => {
    const r = rewardsOf(db, child.id);
    return { outfit: outfitOf(db, child, source), species: r.species };
  }, [db, child, source]);

  const { game, frame } = rt;
  const view = trainView(game);
  const s = game.call.state;
  const stat = s.words[Math.min(s.index, s.words.length - 1)];
  const kind = exampleKind(stat.word);
  const playing = s.phase === "playing";
  const adultModelling = adultModel && playing && s.playKind === "model";
  const frozen = !frame.valid && !playing && !game.busy;
  // "ช่วง N จาก 4": the leg being ridden; after pulling in, the leg just finished
  const legNo = game.done ? Math.max(1, game.at) : game.phase === "arrive" ? game.at : game.at + 1;
  const stopName = (n: number) => (n >= TRAIN_LEGS ? `${cargo.station} (${cargo.receiverName})` : `สถานี ${n}`);

  let line: Line = callStatusLine(s, frame, adultModelling, kind, "", TRAIN_ISSUE);
  if (game.done) line = { tone: "done", icon: "star", text: game.at >= TRAIN_LEGS ? `ส่ง${cargo.name}ถึง${cargo.receiverName}แล้ว!` : "จบรอบแล้ว" };
  else if (game.phase === "ride") line = { tone: "heard", icon: "next", text: "ปู้น ๆ ออกเดินทาง!", sub: "ระหว่างรถวิ่ง เกมยังไม่ฟัง" };
  else if (game.phase === "arrive")
    line = { tone: "done", icon: "star", text: game.at >= TRAIN_LEGS ? `ถึง${cargo.station}แล้ว!` : `ถึงสถานี ${game.at} แล้ว!`, sub: game.at >= TRAIN_LEGS ? `${cargo.receiverName}ได้รับ${cargo.name}แล้ว` : "แตะ “ไปต่อ” ได้เลย" };
  else if (game.phase === "coast") line = { tone: "listen", icon: "skip", text: "รถไฟไหลไปเอง", sub: "ช่วงนี้ข้ามไว้ ไม่นับคำ" };
  else if (game.speaking) line = { tone: "speak", icon: "ear", text: "ไอน้ำเริ่มมาแล้ว!", sub: "พูดจนจบคำ รถไฟจะออกวิ่ง" };
  else if (line.text === "พูดได้เลย") line = { ...line, sub: "พูดแล้วรถไฟจะวิ่งไปสถานีถัดไป" };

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
    rt.gameRef.current?.skip();
  };

  // "ไปต่อ" after the last arrival ends the round outside the frame loop: tell the runtime
  const goOn = () => {
    stopSfx();
    if (rt.gameRef.current?.skipArrive().some((e) => e.type === "finish")) rt.end();
  };

  const save = (endedEarly: boolean, then: "result" | "again") => {
    const g = game;
    if (g.at === 0 && g.attempts.length === 0) {
      showToast("รถไฟยังไม่ได้ออกจากสถานี จึงยังไม่ได้บันทึก");
      if (then === "again") onPlayAgain();
      else navigate("home");
      return;
    }
    // the same round saved again (double tap, back, reopening) keeps one session: its id comes from startedAt
    finishRound({
      child,
      game: "train",
      source,
      startedAt: startedAt.current,
      practiceMs: g.call.state.practiceMs,
      attempts: g.attempts,
      stars: g.voiced,
      train: { legs: g.voiced, total: g.legs, coasted: g.coasted, cargo: cargo.id },
      choice: { kind: "cargo", id: cargo.id, label: cargo.name },
      endedEarly,
    });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกของที่จะส่งใหม่ได้เลย");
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
    : game.phase === "arrive"
      ? { label: "ไปต่อ", icon: "next", onClick: goOn }
      : null;
  const busy = game.done || game.busy;
  const target = { kind: "oral" as const, threshold: plan.oralThreshold };
  const moment = callMoment({ s, status: frame.status, valid: frame.valid, line, word: stat.word, kind, adultModelling, busy: game.phase === "ride" || game.phase === "coast", good: game.done || game.phase === "arrive" });

  return (
    <GameScene
      title={`ส่ง${cargo.name}ให้${cargo.receiverName}`}
      stageClass="stage--train"
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <World3D
            kind="train"
            cargo={cargo.id}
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
      over={is3d ? null : <Train2D view={view} cargo={cargo} species={look.species} reduced={reduced} />}
      moment={moment}
      count={`สถานีที่ ${legNo}`}
      countLabel={`ช่วง ${legNo} จาก ${TRAIN_LEGS}`}
      steps={game.results.map((r, i) => ({
        state: r === "ride" ? "done" : r === "coast" ? "skip" : i === game.at && !game.done ? "now" : "next",
        label: `${stopName(i + 1)} ${r === "ride" ? "วิ่งถึงแล้ว" : r === "coast" ? "ไหลไปเอง (ข้าม)" : "ยังไม่ถึง"}`,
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
          ["ข้าม (รถไหลไปเอง)", `${game.coasted} ช่วง`],
        ],
        notes: <p className="check-sheet__why">
          รถไฟวิ่งหนึ่งช่วงทุกครั้งที่ตรวจพบการลองพูดที่สัญญาณใช้ได้ ความเร็ว ระยะ และเวลาเท่ากันทุกครั้ง ไม่ขึ้นกับความดังหรือค่าเสียงจมูก ช่วงที่ข้ามไม่นับเป็นการพูดและไม่ได้ดาว ของสองอย่างต่างกันแค่ผู้รับกับทางแยก เกณฑ์ออกปาก {plan.oralThreshold}% ของผู้เชี่ยวชาญใช้บันทึกในหน้าผู้ดูแลเท่านั้น ไม่ได้ใช้ตัดสินในฉาก
        </p>,
      }}
      done={{
        pic: <RenderImg name={`train-${cargo.id}-${look.species}`} fallback={<CargoArt cargo={cargo} size={104} />} />,
        title: `ส่ง${cargo.name}ถึง${cargo.receiverName}แล้ว${game.voiced > 0 ? "!" : ""}`,
        text: game.voiced > 0 ? `รถไฟวิ่งด้วยเสียง ${game.voiced} ช่วง` : "รถไฟไหลไปเอง รอบหน้าลองพูดให้รถไฟวิ่งนะ",
        stars: game.voiced,
        actions: [
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => save(false, "result") },
          { label: "เลือกของใหม่", icon: "refresh", onClick: () => save(false, "again") },
        ],
      }}
    />
  );
}

export function TrainScreen() {
  const [cargo, setCargo] = useState<CargoId | null>(null);
  const [round, setRound] = useState(0);
  if (cargo === null) {
    return (
      <CargoPicker
        onPick={(id) => {
          setCargo(id);
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return <TrainRound key={round} cargo={cargoById(cargo)} onPlayAgain={() => setCargo(null)} />;
}
