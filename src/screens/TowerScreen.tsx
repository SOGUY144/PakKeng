import { useEffect, useMemo, useRef, useState } from "react";
import { GameScene, type PadButton } from "../components/GameScene";
import { Icon } from "../components/Icon";
import { PetArt, SpeciesArt } from "../components/IslandArt";
import { RenderImg } from "../components/RenderImg";
import { promptFor } from "../data/plan";
import { chooseTowerPath, ledgerOf, outfitOf, rewardsOf, speciesName, towerPathOf } from "../data/rewards";
import { finishRound } from "../data/rounds";
import type { AvatarSpecies, PetKind } from "../data/schema";
import { getDB, useActiveChild } from "../data/store";
import { floorSpot, TOWER_PATHS, towerPathById, type TowerPath, type TowerPathId } from "../data/towerPaths";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playSuccessChime, stopSfx } from "../lib/sfx";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { showToast } from "../lib/toast";
import type { CallIssue, CallItem } from "../logic/call";
import { towerCue } from "../logic/hapticCues";
import { climbView, TOWER_FLOORS, TowerClimb, type ClimbView } from "../logic/tower";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { callStatusLine, type Line } from "./callStatus";
import { playCue, tapCue } from "./hapticCue";
import { callMoment, lastTry } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";
import "../styles/runner.css";
import "../styles/tower.css";

const TOWER_ISSUE: Record<CallIssue, string> = {
  quiet: "พูดด้วยเสียงปกติอีกครั้งนะ",
  loud: "พูดเสียงสบาย ๆ อีกครั้งนะ",
  lost: "สัญญาณหลุดไปแป๊บหนึ่ง พูดใหม่ได้เลย",
  channel: "รอผู้ใหญ่ช่วยดูไมค์แป๊บหนึ่ง",
};

/** A light 2D picture of one path (the picker's stand-in while its still loads or when it cannot load). */
function PathArt({ path, size = 120 }: { path: TowerPath; size?: number }) {
  const night = path.id === "star";
  const spots = [0, 1, 2, 3, 4, 5].map((f) => floorSpot(path.id, f));
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="14" fill={night ? "#cfc6f6" : "#ffe3ec"} />
      <path d="M48 118V20c0-8 24-8 24 0v98z" fill="#fff" opacity=".75" />
      {spots.map((p, f) => (
        <g key={f} transform={`translate(${60 + p.x * 34} ${108 - f * 18})`}>
          <ellipse rx={f === 0 ? 22 : 15} ry="5" fill="#fff" stroke="#b9a6f2" strokeWidth="1.5" />
          {f > 0 && f < 5 ? (
            night ? (
              <path d="M0-14l2.4 5 5.4.6-4 3.6 1.1 5.3L0-2.2l-4.9 2.7L-3.8-4.8l-4-3.6 5.4-.6z" fill="#f5c542" />
            ) : (
              <path d="M-1-16v12M-1-16l10 3-10 3" stroke="#ee7aa0" strokeWidth="2.4" fill="#ffd877" strokeLinejoin="round" />
            )
          ) : null}
        </g>
      ))}
      {night ? (
        <path d="M66 6a10 10 0 1 0 8 15A8 8 0 0 1 66 6z" fill="#ffd877" />
      ) : (
        <path d="M44 24a16 16 0 0 1 32 0" stroke="#ff9cbc" strokeWidth="4" fill="none" />
      )}
    </svg>
  );
}

/**
 * The reward after a climb: the child picks the way up for the next one, left or right, as stills rendered from the
 * round's own 3D models. The two ways differ only in the view and the keepsake on each floor (same floors, words, timing
 * and rewards), so not picking loses nothing: the next climb keeps the way they had.
 */
function PathReward({ species, picked, onPick }: { species: AvatarSpecies; picked: TowerPathId | null; onPick: (id: TowerPathId) => void }) {
  return (
    <div className="tower-reward" role="group" aria-labelledby="tower-reward-title">
      <p id="tower-reward-title" className="tower-reward__title">
        รอบหน้าอยากปีนทางไหน?
      </p>
      <ul className="tower-reward__list">
        {TOWER_PATHS.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className={`route-card tower-card tower-card--${p.id}${picked === p.id ? " is-picked" : ""}`}
              aria-pressed={picked === p.id}
              onClick={() => {
                tapCue();
                onPick(p.id);
              }}
              aria-label={`${p.name} ทาง${p.side === "left" ? "ซ้าย" : "ขวา"} มี${p.keepsake}ทุกชั้น`}
            >
              <span className="route-card__pic">
                <RenderImg name={`tower-${p.id}-${species}`} fallback={<PathArt path={p} size={96} />} />
              </span>
              <span className="tower-reward__name" lang="th" aria-hidden="true">
                {p.name}
                {picked === p.id ? <Icon name="check" size={18} /> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/**
 * 2D fallback: the same tower as a side stack — the same clouds and zig-zag as the 3D scene (floorSpot), the avatar
 * jumps one cloud per usable word, the lift carries it up on a skip. Reads the same view of the same game, so switching
 * between 3D and 2D mid-round changes nothing.
 */
function Tower2D({ view, path, species, buddy, reduced }: { view: ClimbView; path: TowerPath; species: AvatarSpecies; buddy: PetKind | null; reduced: boolean }) {
  const pos = (f: number) => {
    const p = floorSpot(path.id, f);
    return { x: 50 + p.x * 30, y: 8 + f * 14.5 };
  };
  const a = pos(view.from);
  const b = pos(view.to);
  // reduced motion: a pose swap halfway (no flight through the air); otherwise an arc for a jump, a straight rise for the lift
  const k = view.moving ? (reduced ? (view.k < 0.5 ? 0 : 1) : view.k) : 0;
  const arc = view.moving === "jump" && !reduced ? Math.sin(Math.PI * k) * 7 : 0;
  const x = a.x + (b.x - a.x) * (view.moving === "lift" ? Math.min(1, k * 1.3) : k);
  const y = a.y + (b.y - a.y) * k + arc;
  const crouch = view.moving === "jump" && reduced && view.k < 0.5 ? 1 : view.crouch;
  return (
    <div className={`stage2d tower2d tower2d--${path.id}`}>
      <div className="tower2d__pillar" aria-hidden="true" />
      {[0, 1, 2, 3, 4, 5].map((f) => {
        const p = pos(f);
        const reached = f > 0 && f <= view.floor && view.results[f - 1] !== null;
        const lit = reached && view.results[f - 1] === "jump";
        return (
          <div key={f} className={`tower2d__cloud${f === 0 ? " is-ground" : ""}${f === 5 ? " is-top" : ""}`} style={{ left: pct(p.x / 100), bottom: pct(p.y / 100) }} aria-hidden="true">
            {f > 0 && f < 5 ? <span className={`tower2d__keep${lit ? " is-lit" : ""}`} /> : null}
            {f === 5 ? <span className={`tower2d__goal${view.done && view.floor >= 5 ? " is-lit" : ""}`} /> : null}
          </div>
        );
      })}
      <div
        className={`tower2d__me${view.moving === "lift" ? " is-lift" : ""}${view.landK > 0 ? " is-landing" : ""}`}
        style={{ left: pct(x / 100), bottom: pct(y / 100), ["--crouch" as string]: String(crouch) }}
        aria-hidden="true"
      >
        <SpeciesArt id={species} size={64} />
      </div>
      {buddy ? (
        <div className="tower2d__pet" style={{ left: pct((a.x + (b.x - a.x) * Math.max(0, k - 0.25) / 0.75) / 100 - 0.06), bottom: pct((a.y + (b.y - a.y) * Math.max(0, k - 0.25) / 0.75) / 100) }} aria-hidden="true">
          <PetArt kind={buddy} size={36} />
        </div>
      ) : null}
    </div>
  );
}

function TowerRound({ path, chosen, onPlayAgain }: { path: TowerPath; chosen: boolean; onPlayAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  const startedAt = useRef(new Date().toISOString());
  const [adultModel, setAdultModel] = useState(false);
  const [picked, setPicked] = useState<TowerPathId | null>(null);
  const [, setVoices] = useState(0);
  const items = useMemo<CallItem[]>(() => {
    const prompts = (plan.words.length ? plan.words : ["ปา"]).map((w) => promptFor(w, plan.level));
    return Array.from({ length: TOWER_FLOORS }, (_, k) => ({ id: String(k), word: prompts[k % prompts.length], resonance: "oral" }));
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
    () => new TowerClimb(items, plan.oralThreshold),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      for (const e of events) {
        // sound only while the game is not listening (landing); silenced before it listens again
        if (e.type === "land") playSuccessChime();
        else if (e.type === "ready" || e.type === "finish") stopSfx();
        // optional vibration: one per floor jumped by voice, at the landing (the top is the reward); then the re-arm guard
        playCue(towerCue(e, round), frame, (t) => game.call.holdUntil(t));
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

  // the round re-renders every frame: read the character, clothes and pet once per data change
  const look = useMemo(() => {
    const r = rewardsOf(db, child.id);
    return { outfit: outfitOf(db, child, source), species: r.species, buddy: ledgerOf(r, source).buddy };
  }, [db, child, source]);

  const { game, frame } = rt;
  const view = climbView(game);
  const s = game.call.state;
  const stat = s.words[Math.min(s.index, s.words.length - 1)];
  const kind = exampleKind(stat.word);
  const playing = s.phase === "playing";
  const adultModelling = adultModel && playing && s.playKind === "model";
  const frozen = !frame.valid && !playing && !game.busy;
  // "ชั้น N จาก 5": the floor being climbed to; after a landing, the floor just reached
  const floorNo = game.done ? Math.max(1, game.at) : game.phase === "land" ? game.at : game.at + 1;
  const hero = speciesName(look.species);

  let line: Line = callStatusLine(s, frame, adultModelling, kind, "", TOWER_ISSUE);
  if (game.done) line = { tone: "done", icon: "star", text: game.at >= TOWER_FLOORS ? "ถึงยอดเมฆแล้ว!" : "จบรอบแล้ว" };
  else if (game.phase === "jump") line = { tone: "heard", icon: "next", text: "กระโดด!", sub: "ระหว่างกระโดด เกมยังไม่ฟัง" };
  else if (game.phase === "land") line = { tone: "done", icon: "star", text: `ถึงชั้น ${game.at} แล้ว!`, sub: game.at >= TOWER_FLOORS ? "ยอดเมฆแล้ว" : "แตะ “ชั้นต่อไป” ได้เลย" };
  else if (game.phase === "lift") line = { tone: "listen", icon: "skip", text: "ลิฟต์เมฆพาขึ้นไป", sub: "ชั้นนี้ข้ามไว้ ไม่นับคำ" };
  else if (game.speaking) line = { tone: "speak", icon: "ear", text: "ย่อตัวแล้ว!", sub: `พูดจนจบคำ ${hero}จะกระโดด` };
  else if (line.text === "พูดได้เลย") line = { ...line, sub: `พูดแล้ว${hero}จะกระโดดขึ้นชั้นถัดไป` };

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

  // "ชั้นต่อไป" after the last landing ends the round outside the frame loop: tell the runtime
  const nextFloor = () => {
    stopSfx();
    if (rt.gameRef.current?.skipLand().some((e) => e.type === "finish")) rt.end();
  };

  /** Saves the round; false when there was nothing to save. */
  const save = (endedEarly: boolean): boolean => {
    const g = game;
    if (g.at === 0 && g.attempts.length === 0) {
      showToast("ยังไม่ได้ปีนในรอบนี้ จึงยังไม่ได้บันทึก");
      return false;
    }
    // the same round saved again (double tap, back, reopening) keeps one session: its id comes from startedAt
    finishRound({
      child,
      game: "tower",
      source,
      startedAt: startedAt.current,
      practiceMs: g.call.state.practiceMs,
      attempts: g.attempts,
      stars: g.voiced,
      tower: { floors: g.voiced, total: g.floors, skipped: g.skipped, path: path.id },
      // "เด็กเลือก" in the history only when the child did pick this way after an earlier climb
      choice: chosen ? { kind: "path", id: path.id, label: path.name } : null,
      endedEarly,
    });
    return true;
  };

  // the climb is saved as soon as it ends, before the reward: leaving from the end card loses nothing
  useEffect(() => {
    if (rt.ended) save(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rt.ended]);

  const pick = (id: TowerPathId) => {
    chooseTowerPath(child.id, id);
    setPicked(id);
  };

  const finishEarly = () => {
    rt.gameRef.current?.finish();
    navigate(save(true) ? "result" : "home");
  };

  const is3d = mode.kind === "3d";
  const primary: PadButton | null = adultModelling
    ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
    : game.phase === "land"
      ? { label: game.at >= TOWER_FLOORS ? "ไปต่อ" : "ชั้นต่อไป", icon: "next", onClick: nextFloor }
      : null;
  const busy = game.done || game.busy;
  const target = { kind: "oral" as const, threshold: plan.oralThreshold };
  const moment = callMoment({ s, status: frame.status, valid: frame.valid, line, word: stat.word, kind, adultModelling, busy: game.phase === "jump" || game.phase === "lift", good: game.done || game.phase === "land" });
  const top = game.at >= game.floors;

  return (
    <GameScene
      title={`ปีน${path.name}`}
      stageClass={`stage--tower stage--tower-${path.id}`}
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <World3D
            kind="tower"
            path={path.id}
            tier={mode.tier}
            active={rt.paused === null}
            reduced={reduced}
            gameRef={rt.gameRef}
            frameRef={rt.frameRef}
            outfit={look.outfit}
            species={look.species}
            buddy={look.buddy ?? ""}
          />
        ) : null
      }
      over={is3d ? null : <Tower2D view={view} path={path} species={look.species} buddy={look.buddy} reduced={reduced} />}
      moment={moment}
      count={`ชั้นที่ ${floorNo}`}
      countLabel={`ชั้น ${floorNo} จาก ${TOWER_FLOORS}`}
      steps={game.results.map((r, i) => ({
        state: r === "jump" ? "done" : r === "skip" ? "skip" : i === game.at && !game.done ? "now" : "next",
        label: `ชั้น ${i + 1} ${r === "jump" ? "กระโดดถึงแล้ว" : r === "skip" ? "ลิฟต์เมฆ (ข้าม)" : "ยังไม่ถึง"}`,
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
          ["ข้าม (ลิฟต์เมฆ)", `${game.skipped} ชั้น`],
        ],
        notes: <p className="check-sheet__why">
          กระโดดหนึ่งชั้นทุกครั้งที่ตรวจพบการลองพูดที่สัญญาณใช้ได้ ความสูง ระยะ และเวลาของการกระโดดเท่ากันทุกครั้ง ไม่ขึ้นกับความดังหรือค่าเสียงจมูก ชั้นที่ข้ามไม่นับเป็นการพูดและไม่ได้ดาว ทางซ้ายและขวาต่างกันแค่วิวกับของประดับ เกณฑ์ออกปาก {plan.oralThreshold}% ของผู้เชี่ยวชาญใช้บันทึกในหน้าผู้ดูแลเท่านั้น ไม่ได้ใช้ตัดสินในฉาก
        </p>,
      }}
      done={{
        title: top ? `ถึงยอดเมฆแล้ว${game.voiced > 0 ? "!" : ""}` : `ปีนได้ ${game.at} ชั้น`,
        text: game.voiced > 0 ? `กระโดดด้วยเสียง ${game.voiced} ชั้น` : "ลิฟต์เมฆพาขึ้นมา",
        stars: game.voiced,
        extra: <PathReward species={look.species} picked={picked} onPick={pick} />,
        actions: [
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => navigate("result") },
          { label: "ปีนอีกรอบ", icon: "refresh", onClick: onPlayAgain },
        ],
      }}
    />
  );
}

export function TowerScreen() {
  const child = useActiveChild();
  // read when a climb starts: a pick made on its end card is for the next one
  const [climb, setClimb] = useState(() => ({ round: 1, ...towerPathOf(getDB(), child.id) }));
  return <TowerRound key={climb.round} path={towerPathById(climb.path)} chosen={climb.chosen} onPlayAgain={() => setClimb((c) => ({ round: c.round + 1, ...towerPathOf(getDB(), child.id) }))} />;
}
