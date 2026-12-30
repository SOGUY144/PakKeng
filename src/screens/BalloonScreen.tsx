import "../styles/balloon.css";
import { useEffect, useRef, useState, type CSSProperties, useMemo } from "react";
import { Bunny } from "../components/Art";
import type { IconName } from "../components/Icon";
import { GameScene, type PadButton } from "../components/GameScene";
import { RenderImg } from "../components/RenderImg";
import { TripBalloon, TripLandmark, TripPicture, TripPin } from "../components/TripArt";
import { PickScene } from "../components/PickScene";
import { fmtSec1 } from "../data/format";
import { promptFor } from "../data/plan";
import { outfitOf, rewardsOf } from "../data/rewards";
import { finishRound } from "../data/rounds";
import { useActiveChild } from "../data/store";
import { TRIPS, tripById, type Trip, type TripId } from "../data/trips";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playSuccessChime, stopSfx } from "../lib/sfx";
import { exampleKind, playExample, stopExample, subscribeVoices, type ExampleKind } from "../lib/speech";
import { showToast } from "../lib/toast";
import { BALLOONS_PER_ROUND, BalloonGame, type BalloonIssue } from "../logic/balloon";
import { signalKind } from "../signal/mock";
import type { SignalFrame } from "../signal/SignalProcessor";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { balloonCue } from "../logic/hapticCues";
import { playCue } from "./hapticCue";
import { airOf, hasTrouble, lastTry, type GameMoment } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";

type Tone = "listen" | "speak" | "heard" | "retry" | "warn" | "done";

interface Line {
  tone: Tone;
  icon: IconName;
  text: string;
  sub?: string;
}

/** Calm lines for voice the game cannot use: never "louder", never a failure; the balloon simply waits. */
const ISSUE_LINE: Record<BalloonIssue, Line> = {
  loud: { tone: "retry", icon: "ear", text: "เบาลงหน่อยก็ได้ยินนะ", sub: "พูดเสียงสบาย ๆ บอลลูนรออยู่ที่เดิม" },
  quiet: { tone: "retry", icon: "ear", text: "ยังได้ยินไม่ชัด", sub: "พูดเสียงปกติสบาย ๆ ก็พอ ไม่ต้องตะโกน" },
};

/** Trip colours and sky for CSS (picker card, stage sky, name tag). */
const tripVars = (t: Trip) =>
  ({ "--trip-ink": t.ink, "--trip-sky-top": t.sky[0], "--trip-sky-mid": t.sky[1], "--trip-sky-low": t.sky[2] }) as CSSProperties;

/** One short line the child can follow: is the game playing a sound, listening, resting, or does the balloon rise? */
function statusLine(g: BalloonGame, frame: SignalFrame, adultModel: boolean, kind: ExampleKind, place: string): Line {
  const s = g.state;
  if (s.done) return { tone: "done", icon: "star", text: s.completed === g.cfg.balloonsPerRound ? "ส่งบอลลูนครบแล้ว!" : "จบรอบแล้ว" };
  if (s.phase === "playing") {
    return adultModel
      ? { tone: "listen", icon: "user", text: "ผู้ใหญ่พูดคำนี้ให้ฟังนะ", sub: "เกมยังไม่ฟังไมค์ระหว่างนี้" }
      : { tone: "listen", icon: "speaker", text: "ฟังนะ…", sub: "เกมยังไม่ฟังไมค์ระหว่างเล่นเสียง" };
  }
  if (frame.status === "disconnected") return { tone: "warn", icon: "unplug", text: "อุปกรณ์หลุด", sub: "บอลลูนรออยู่ที่เดิม รอผู้ใหญ่ต่อใหม่" };
  if (frame.status === "connecting") return { tone: "warn", icon: "plug", text: "กำลังต่ออุปกรณ์…", sub: "บอลลูนรออยู่ที่เดิม" };
  if (frame.status === "stale") return { tone: "warn", icon: "alert", text: "สัญญาณยังไม่มา", sub: "รอแป๊บหนึ่ง บอลลูนรออยู่ที่เดิม" };
  if (frame.status === "channel") return { tone: "warn", icon: "alert", text: "ไมค์ยังไม่พร้อม", sub: "รอผู้ใหญ่ช่วยดูสายไมค์" };
  if (g.resting) return { tone: "heard", icon: "star", text: `ส่งถึง${place}แล้ว!`, sub: "พักหายใจสบาย ๆ พร้อมแล้วค่อยส่งลูกถัดไป" };
  if (s.phase === "settle") return { tone: "speak", icon: "ear", text: "ถึงตาหนูแล้ว" };
  if (!s.armed && frame.speaking) return { tone: "speak", icon: "ear", text: "หยุดแป๊บหนึ่ง แล้วค่อยเริ่มพูด" };
  if (s.issue) return ISSUE_LINE[s.issue];
  if (s.inZone) return { tone: "heard", icon: "check", text: "บอลลูนลอยขึ้นแล้ว", sub: "พูดต่อสบาย ๆ หยุดหายใจได้" };
  if (s.speaking) return { tone: "speak", icon: "ear", text: "กำลังฟัง…", sub: "ให้เสียงออกทางปาก บอลลูนจะลอยขึ้น" };
  if (s.holdMs > 0) return { tone: "speak", icon: "ear", text: "พูดต่อได้เลย", sub: "บอลลูนรออยู่ ไม่ตก หายใจก่อนก็ได้" };
  if (s.listens > 0 || kind === "none") return { tone: "speak", icon: "ear", text: "พูดได้เลย", sub: "บอลลูนจะลอยขึ้นตามเสียงพูด" };
  return { tone: "listen", icon: "speaker", text: "ฟังคำก่อนนะ" };
}

/** The pick changes the destination, its pin and the balloons' colours, never the plan. */
function TripPicker({ onPick }: { onPick: (id: TripId) => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const species = rewardsOf(db, child.id).species;
  return (
    <PickScene
      title="พาบอลลูนไปส่ง"
      ask="วันนี้ส่งบอลลูนไปไหน"
      how="แตะที่ที่อยากไป ใช้เสียงพาบอลลูนลอย"
      choices={TRIPS.map((t) => ({ id: t.id, name: t.name, aria: `ส่งบอลลูนไป${t.name}`, art: <RenderImg name={`trip-${t.id}-${species}`} fallback={<TripPicture trip={t} />} /> }))}
      onPick={onPick}
      threshold={child.plan.oralThreshold}
      world={{ game: "balloon", species, outfit: outfitOf(db, child, signalKind()) }}
    />
  );
}

/** 2D fallback: the same trip as flat pictures — the balloon rises with the progress to the pin at the destination. */
function Balloon2D({ g, trip }: { g: BalloonGame; trip: Trip }) {
  const s = g.state;
  const n = g.cfg.balloonsPerRound;
  const resting = g.resting;
  const progress = Math.min(1, g.cfg.holdMs > 0 ? s.holdMs / g.cfg.holdMs : 0);
  const arrived = resting || (s.done && s.results.at(-1) === "delivered");
  const delivered = s.results.filter((r) => r === "delivered").length;
  const tied = resting ? delivered - 1 : delivered;
  const onPad = !s.done && s.results.length < n;
  return (
    <div className="stage2d sky2d" data-trip={trip.id}>
      <div className="sky2d__cloud sky2d__cloud--a" aria-hidden="true" />
      <div className="sky2d__cloud sky2d__cloud--b" aria-hidden="true" />
      <div className="sky2d__ground" aria-hidden="true" />
      <div className="sky2d__dest" aria-hidden="true">
        <TripLandmark trip={trip} className="sky2d__landmark" />
        <ul className="sky2d__tied">
          {Array.from({ length: Math.max(0, tied) }, (_, i) => (
            <li key={i}>
              <TripBalloon trip={trip} />
            </li>
          ))}
        </ul>
      </div>
      <span className="sky2d__tag">{trip.name}</span>
      <div className="sky2d__route" aria-hidden="true">
        <span className="sky2d__routefill" style={{ height: `${(arrived ? 1 : s.done ? 0 : progress) * 100}%` }} />
      </div>
      <TripPin className="sky2d__pin" />
      <div className="sky2d__pad" aria-hidden="true" />
      {resting ? (
        <div className="sky2d__craft sky2d__craft--docked" aria-hidden="true">
          <TripBalloon trip={trip} />
        </div>
      ) : null}
      {onPad ? (
        <div
          className={`sky2d__craft${resting ? " is-breathing" : ""}${s.inZone ? " is-inzone" : ""}${s.speaking ? " is-heard" : ""}`}
          style={{ "--p": resting ? 0 : progress } as CSSProperties}
          aria-hidden="true"
        >
          <TripBalloon trip={trip} />
        </div>
      ) : null}
      <div className="sky2d__bunny" aria-hidden="true">
        <Bunny size={42} />
      </div>
    </div>
  );
}

function TripRound({ trip, onPickAgain }: { trip: Trip; onPickAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  const startedAt = useRef(new Date().toISOString());
  const tagRef = useRef<HTMLSpanElement>(null);
  const [adultModel, setAdultModel] = useState(false);
  const [, setVoices] = useState(0);

  // Thai voices load asynchronously: re-render when the list changes so "ฟังคำ" knows what it can play.
  useEffect(() => subscribeVoices(() => setVoices((n) => n + 1)), []);
  useEffect(
    () => () => {
      stopExample();
      stopSfx();
    },
    [],
  );

  const rt = useGameRuntime(
    () =>
      new BalloonGame({
        oralThreshold: plan.oralThreshold,
        holdMs: plan.balloonHoldSec * 1000,
        balloonsPerRound: BALLOONS_PER_ROUND,
        restBetween: true,
      }),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      // a balloon reached the pin: a short chime while the game rests (the mics are not counted until
      // "ส่งลูกถัดไป", which stops the chime first; the logic's settle window covers the tail)
      if (events.some((e) => e.type === "balloon-complete")) playSuccessChime();
      // optional vibration at the pin, only while the game rests (never while it counts a held sound)
      const counting = !game.resting && !game.state.done;
      for (const e of events) playCue(balloonCue(e, round), frame, (t) => game.holdUntil(t), counting);
      return events.some((e) => e.type === "done");
    },
  );

  const { game, frame } = rt;
  const s = game.state;
  const N = game.cfg.balloonsPerRound;
  const thr = game.cfg.oralThreshold;
  const holdSec = game.cfg.holdMs / 1000;
  // level 3 (repeated syllables) does not fit holding a sound: the balloon uses the prolonged form, as before
  const level = plan.level === 3 ? 1 : plan.level;
  const wordAt = (i: number) => plan.words[i % plan.words.length] ?? "อา";
  const at = Math.min(s.results.length, N - 1);
  const word = promptFor(wordAt(at), level);
  const kind = exampleKind(wordAt(at));
  const playing = s.phase === "playing";
  const resting = game.resting;
  // only meaningful while the example is "playing" (pause / skip / next move the game out of that phase)
  const adultModelling = adultModel && playing;
  const line = statusLine(game, frame, adultModelling, kind, trip.name);
  const frozen = !frame.valid && !playing;

  // Pausing (button or tab hidden) stops any example that is still playing; the game itself has left "playing".
  useEffect(() => {
    if (rt.paused !== null) {
      stopExample();
      stopSfx();
    }
  }, [rt.paused]);

  const settleAudio = () => {
    stopExample();
    stopSfx();
    setAdultModel(false);
  };

  const listen = () => {
    const g = rt.gameRef.current;
    if (!g || g.state.done) return;
    stopSfx();
    g.listenStart();
    if (kind === "none") {
      setAdultModel(true);
      return;
    }
    setAdultModel(false);
    // the plain word (a recorded file or the device's Thai voice); the screen shows how long to hold it
    void playExample(wordAt(Math.min(g.index, N - 1))).then((r) => {
      if (rt.gameRef.current !== g) return;
      if (r === "ended") g.listenEnd(performance.now());
      else if (r === "error") setAdultModel(true);
    });
  };

  const adultDone = () => {
    setAdultModel(false);
    rt.gameRef.current?.listenEnd(performance.now());
  };

  /** "ส่งลูกถัดไป": the child ends the rest; a sound cut off here still gets its settle window in the logic. */
  const sendNext = () => {
    settleAudio();
    rt.gameRef.current?.nextBalloon();
  };

  const skip = () => {
    const g = rt.gameRef.current;
    if (!g) return;
    settleAudio();
    if (g.skip().some((e) => e.type === "done")) rt.end();
  };

  /** Save this round for the caregiver: today's balloon summary plus the child's trip. */
  const save = (endedEarly: boolean, then: "result" | "again") => {
    const st = game.state; // read fresh: finish() may have just replaced it
    if (st.attempts.length === 0 && st.totalInZoneMs === 0) {
      showToast("ยังไม่มีเสียงที่ใช้ได้ในรอบนี้ จึงยังไม่ได้บันทึก");
      if (then === "again") onPickAgain();
      else navigate("home");
      return;
    }
    finishRound({
      child,
      game: "balloon",
      source: signalKind(),
      startedAt: startedAt.current,
      practiceMs: st.practiceMs,
      attempts: st.attempts,
      stars: st.stars,
      balloon: {
        completed: st.completed,
        target: N,
        inZoneSec: Math.round(st.totalInZoneMs / 100) / 10,
        speakingSec: Math.round(st.speakingMs / 100) / 10,
        holdSec,
      },
      choice: { kind: "trip", id: trip.id, label: trip.name },
      endedEarly,
    });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกที่ส่งรอบใหม่ได้เลย");
      onPickAgain();
    } else navigate("result");
  };

  const finishEarly = () => {
    settleAudio();
    rt.gameRef.current?.finish();
    save(true, "result");
  };

  const restart = () => {
    settleAudio();
    startedAt.current = new Date().toISOString();
    rt.restart();
  };

  // one round = one signal source: switching demo <-> device mid-round starts the round again (nothing is mixed)
  const source = useSourceGuard(restart);
  const look = useMemo(() => ({ outfit: outfitOf(db, child, source), species: rewardsOf(db, child.id).species }), [db, child, source]);

  const is3d = mode.kind === "3d";
  const primary: PadButton | null = adultModelling
    ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
    : resting
      ? { label: "ส่งลูกถัดไป", icon: "next", onClick: sendNext }
      : null;
  const target = { kind: "oral" as const, threshold: thr };
  const trouble = hasTrouble(frame.status);
  const moment: GameMoment = {
    line,
    word,
    air: airOf(word),
    playing: !playing ? null : adultModelling ? "adult" : "example",
    settling: s.phase === "settle",
    hearing: (s.speaking || s.inZone) && frame.valid,
    good: s.done || (resting && !trouble && !playing),
    trouble,
    holdOn: !s.armed && frame.speaking,
    askListen: kind !== "none" && s.listens === 0 && !s.issue && !s.speaking && !s.inZone && s.holdMs === 0,
  };

  return (
    <GameScene
      title={`ส่งบอลลูนไป${trip.name}`}
      stageClass="stage--balloon stage--trip"
      style={tripVars(trip)}
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <>
            <World3D
              kind="balloon"
              destination={trip.id}
              outfit={look.outfit}
              species={look.species}
              tier={mode.tier}
              active={rt.paused === null}
              reduced={reduced}
              gameRef={rt.gameRef}
              frameRef={rt.frameRef}
              threshold={thr}
              labelRef={tagRef}
            />
            <span ref={tagRef} className="balloon-dest" aria-hidden="true">
              {trip.name}
            </span>
          </>
        ) : null
      }
      over={is3d ? null : <Balloon2D g={game} trip={trip} />}
      moment={moment}
      count={`ลูกที่ ${at + 1}`}
      countLabel={`ส่งถึง${trip.name}แล้ว ${s.completed} จาก ${N} ลูก`}
      steps={Array.from({ length: N }, (_, i) => {
        const r = s.results[i];
        return {
          state: r === "delivered" ? "done" : r === "skipped" ? "skip" : !s.done && i === s.results.length ? "now" : "next",
          label: `ลูกที่ ${i + 1} ${r === "delivered" ? "ส่งถึงแล้ว" : r === "skipped" ? "ข้ามไว้" : "ยังไม่ถึง"}`,
        };
      })}
      listen={{ label: s.listens > 0 ? "ฟังอีกครั้ง" : "ฟังคำ", icon: "speaker", onClick: listen, disabled: playing || s.done }}
      main={primary}
      skip={{ label: "ข้าม", icon: "skip", onClick: skip, disabled: s.done }}
      rt={rt}
      onRetry={null}
      onRestart={restart}
      onFinish={finishEarly}
      onHome={() => navigate("home")}
      source={source}
      adult={{
        target,
        issue: s.issue,
        last: lastTry(s.attempts, target),
        facts: [
          ["ลูกนี้ออกปากถึงเกณฑ์แล้ว", `${fmtSec1(s.holdMs)} / ${holdSec} วินาที`],
          ["รวมทั้งรอบ", `${fmtSec1(s.totalInZoneMs)} วินาที`],
        ],
        notes: (
          <>
            <p className="check-sheet__why">
              บอลลูนลอยขึ้นเมื่อมีเสียงที่ใช้ได้และออกปากอย่างน้อย {thr}% (เกณฑ์ในแผน) ทุกค่าที่ผ่านเกณฑ์ลอยเท่ากัน เวลาเป็นแบบสะสม หยุดหายใจแล้วไม่เริ่มใหม่ ครบ {holdSec} วินาทีแล้วพัก ไม่นับเสียงระหว่างพัก ระหว่างเสียงตัวอย่าง และ 0.45 วินาทีหลังจากนั้น เสียงล้นหรือเบาเกินไปไม่นับและไม่หัก
            </p>
          <p className="check-sheet__why">
              เสียงตัวอย่าง:{" "}
              {kind === "recording" ? "ไฟล์เสียงที่อัดไว้" : kind === "tts" ? "เสียงสังเคราะห์ภาษาไทยของเครื่อง (ชั่วคราว ควรแทนด้วยเสียงที่นักแก้ไขการพูดอัด)" : "เครื่องนี้ไม่มีเสียงภาษาไทย ให้ผู้ใหญ่พูดตัวอย่างแทน"}
            </p>
          </>
        ),
      }}
      done={{
        pic: s.completed > 0 ? <RenderImg name={`trip-${trip.id}-${look.species}`} fallback={<TripPicture trip={trip} balloons={s.completed} />} /> : null,
        title: s.completed === 0 ? "จบรอบแล้ว" : s.completed === N ? "ส่งครบแล้ว!" : `ส่งถึง${trip.name}แล้ว!`,
        text: s.completed > 0 ? `บอลลูนถึง${trip.name} ${s.completed} จาก ${N} ลูก` : "ไว้รอบหน้ามาพาบอลลูนไปส่งกันใหม่นะ",
        stars: s.stars,
        actions: [
          { label: "เลือกที่ส่งใหม่", icon: "refresh", onClick: () => save(false, "again") },
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => save(false, "result") },
        ],
      }}
    />
  );
}

export function BalloonScreen() {
  const [picked, setPicked] = useState<TripId | null>(null);
  const [round, setRound] = useState(0);
  const trip = tripById(picked);
  if (!trip) {
    return (
      <TripPicker
        onPick={(id) => {
          setPicked(id);
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return <TripRound key={round} trip={trip} onPickAgain={() => setPicked(null)} />;
}
