import "../styles/gate.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bunny, CloudPal } from "../components/Art";
import { DoorArt } from "../components/DoorArt";
import type { IconName } from "../components/Icon";
import { GameScene, type PadButton } from "../components/GameScene";
import { RenderImg } from "../components/RenderImg";
import { PickScene } from "../components/PickScene";
import { outfitOf, rewardsOf } from "../data/rewards";
import { DOORS, LOCK_BEADS, doorById, type Door, type DoorId } from "../data/doors";
import { fmtPct } from "../data/format";
import { runNoteLine } from "../data/resultCards";
import { finishRound, getPendingRunner, summarizeGate, type PendingRunner } from "../data/rounds";
import type { Child } from "../data/schema";
import { useActiveChild } from "../data/store";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { exampleKind, playExample, stopExample, subscribeVoices, type ExampleKind } from "../lib/speech";
import { showToast } from "../lib/toast";
import { totals } from "../logic/common";
import { GATE_OPEN_MS, GATE_SKIP_AFTER, GateGame, type GateState } from "../logic/gate";
import { ROUTE_LEGS } from "../logic/route";
import { signalKind } from "../signal/mock";
import type { SignalFrame } from "../signal/SignalProcessor";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { gateCue } from "../logic/hapticCues";
import { playCue } from "./hapticCue";
import { hasTrouble, lastTry, type GameMoment } from "./gameView";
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

/** One short line the child can follow: is the game playing the word, listening, opening the door, or waiting for the device? */
function gateLine(s: GateState, frame: SignalFrame, adultModel: boolean, kind: ExampleKind, place: string): Line {
  if (s.open) return { tone: "done", icon: "star", text: "ประตูเปิดแล้ว!", sub: `ข้างหลังคือ${place}` };
  if (s.phase === "playing") {
    return adultModel
      ? { tone: "listen", icon: "user", text: "ผู้ใหญ่พูดคำนี้ให้ฟังนะ", sub: "เกมยังไม่ฟังไมค์ระหว่างนี้" }
      : { tone: "listen", icon: "speaker", text: "ฟังนะ…", sub: "เกมยังไม่ฟังไมค์ระหว่างเล่นเสียง" };
  }
  // device trouble: the door just waits — nothing is counted and nothing is taken away
  if (frame.status === "disconnected") return { tone: "warn", icon: "unplug", text: "อุปกรณ์หลุด", sub: "ประตูรออยู่ รอผู้ใหญ่ต่อใหม่นะ" };
  if (frame.status === "connecting") return { tone: "warn", icon: "plug", text: "กำลังต่ออุปกรณ์…", sub: "ประตูรออยู่" };
  if (frame.status === "stale") return { tone: "warn", icon: "alert", text: "สัญญาณยังไม่มา", sub: "รอแป๊บหนึ่ง ประตูรออยู่" };
  if (frame.status === "channel") return { tone: "warn", icon: "alert", text: "ไมค์ยังไม่พร้อม", sub: "รอผู้ใหญ่ช่วยดูสายไมค์" };
  if (s.phase === "settle") return { tone: "speak", icon: "ear", text: "ถึงตาหนูแล้ว" };
  if (s.speaking) {
    return s.inZone
      ? { tone: "heard", icon: "ear", text: "ประตูกำลังเปิด…", sub: "พูดต่อได้เลย" }
      : { tone: "speak", icon: "ear", text: "กำลังฟัง…", sub: "ให้เสียงก้องที่จมูกอีกนิด" };
  }
  if (!s.armed && frame.speaking) return { tone: "speak", icon: "ear", text: "ถึงตาหนูแล้ว", sub: "หยุดแป๊บหนึ่ง แล้วพูดใหม่นะ" };
  if (s.listens > 0 || s.attempts.length > 0 || kind === "none") return { tone: "speak", icon: "ear", text: "พูดได้เลย", sub: "พูดกี่ครั้งก็ได้ ลูกปัดจะค่อย ๆ ติด" };
  return { tone: "listen", icon: "speaker", text: "ฟังคำก่อนนะ" };
}

/** Leaving the door picker after a run: the run is kept, with the gate marked skipped (as "จบรอบและดูสรุป" on the gate did). */
function saveRunOnly(child: Child, pending: PendingRunner): void {
  finishRound({
    child,
    game: "runner",
    source: pending.source ?? signalKind(),
    startedAt: pending.startedAt,
    practiceMs: pending.practiceMs,
    attempts: pending.attempts,
    stars: pending.stars,
    gate: summarizeGate([], false, true),
    choice: pending.choice ?? null,
    endedEarly: !pending.completed,
  });
  navigate("result");
}

/** The pick sets the door's look and what waits behind it (the word and the target stay the plan's). Doors opened on this visit stay lit. */
function DoorPicker({ opened, fromRun, onPick, onBack }: { opened: DoorId[]; fromRun: boolean; onPick: (id: DoorId) => void; onBack: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  return (
    <PickScene
      title="เปิดประตู"
      ask="อยากเปิดประตูบานไหน"
      how={fromRun ? "วิ่งมาถึงประตูแล้ว แตะบานที่อยากเปิด" : "ข้างหลังมีที่ไม่เหมือนกัน แตะบานที่อยากเปิด"}
      choices={DOORS.map((d) => {
        const done = opened.includes(d.id);
        return {
          id: d.id,
          name: d.short,
          sub: done ? d.behind.name : undefined,
          aria: done ? `เปิด${d.name}อีกครั้ง ข้างหลังคือ${d.behind.name}` : `เปิด${d.name}`,
          art: <RenderImg key={done ? "open" : "shut"} name={done ? `door-${d.id}-open` : `door-${d.id}`} fallback={<DoorArt door={d} open={done} />} />,
        };
      })}
      onPick={onPick}
      onBack={fromRun ? onBack : undefined}
      threshold={child.plan.oralThreshold}
      world={{ game: "gate", species: rewardsOf(db, child.id).species, outfit: outfitOf(db, child, signalKind()), opened: opened.join(",") }}
    />
  );
}

/** The twelve beads around the lock, two to a dot on the notepad. */
const DOTS = LOCK_BEADS / 2;

/** 2D fallback: the same door, beads and bolt; it opens on the same event and shows what is behind. */
function Gate2D({ s, door }: { s: GateState; door: Door }) {
  return (
    <div className={`stage2d gate2d${s.open ? " is-open" : ""}`}>
      <div className="gate2d__door" aria-hidden="true">
        <DoorArt door={door} open={s.open} progress={s.progress} live={s.inZone} />
      </div>
      <div className={`gate2d__bunny${s.speaking && !s.open ? " is-singing" : ""}`} aria-hidden="true">
        <Bunny size={50} />
      </div>
      <div className="gate2d__cloud" aria-hidden="true">
        <CloudPal size={58} />
      </div>
    </div>
  );
}

function DoorRound({ door, onOpened, onAgain }: { door: Door; onOpened: (id: DoorId) => void; onAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  // a run handed over to the door: saved together with it as one round (read again for every new door)
  const pending = useMemo(() => getPendingRunner(child.id), [child.id]);
  const startedAt = useRef<string | null>(null);
  const [adultModel, setAdultModel] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [, setVoices] = useState(0);
  const word = plan.nasalWords[0] ?? "มา";
  const sourceNow = signalKind();
  const outfit = useMemo(() => outfitOf(db, child, sourceNow), [db, child, sourceNow]);
  const species = useMemo(() => rewardsOf(db, child.id).species, [db, child.id]);

  // Thai voices load asynchronously: re-render when the list changes so "ฟังคำ" knows what it can play.
  useEffect(() => subscribeVoices(() => setVoices((n) => n + 1)), []);
  useEffect(() => () => stopExample(), []);
  useEffect(() => {
    startedAt.current = new Date().toISOString();
  }, []);

  const rt = useGameRuntime(
    () => new GateGame({ nasalThreshold: plan.gateThreshold, openMs: GATE_OPEN_MS }),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      // optional vibration when the door opens (the round stops listening at that frame)
      for (const e of events) playCue(gateCue(e, round), frame, (t) => game.holdUntil(t));
      return events.some((e) => e.type === "open");
    },
  );

  const { game, frame } = rt;
  const s = game.state;
  const thr = game.cfg.nasalThreshold;
  const kind = exampleKind(word);
  const playing = s.phase === "playing";
  // only meaningful while the word is "playing" (pause and retry move the game out of that phase)
  const adultModelling = adultModel && playing;
  const line = gateLine(s, frame, adultModelling, kind, door.behind.name);
  const frozen = !frame.valid && !playing;
  const stars = (pending?.stars ?? 0) + (s.open ? 1 : 0);
  const canSkip = !s.open && s.attempts.length >= GATE_SKIP_AFTER;
  const pct = Math.round(s.progress * 100);
  const said = totals(s.attempts);
  const isOpen = s.open;

  // Pausing (button or tab hidden) stops the word if it is still playing; the game itself has left "playing".
  useEffect(() => {
    if (rt.paused !== null) stopExample();
  }, [rt.paused]);

  // The door opened: let the bolt slide, the leaves swing and the view reach the doorway before the card comes up.
  useEffect(() => {
    if (!isOpen) return;
    onOpened(door.id);
    const id = setTimeout(() => setShowDone(true), reduced ? 3300 : 2600); // after the door has swung open (slower with reduced motion)
    return () => clearTimeout(id);
  }, [isOpen, reduced, door.id, onOpened]);

  const listen = () => {
    const g = rt.gameRef.current;
    if (!g || g.state.open) return;
    g.listenStart();
    if (kind === "none") {
      setAdultModel(true);
      return;
    }
    setAdultModel(false);
    void playExample(word).then((r) => {
      if (rt.gameRef.current !== g) return;
      if (r === "ended") g.listenEnd(performance.now());
      else if (r === "error") setAdultModel(true);
    });
  };

  const adultDone = () => {
    setAdultModel(false);
    rt.gameRef.current?.listenEnd(performance.now());
  };

  /** "ลองใหม่": the word in progress is not counted; the door keeps every bead it has. */
  const retry = () => {
    stopExample();
    setAdultModel(false);
    rt.gameRef.current?.retry();
  };

  /** Save as before (a handed-over run → one combined round), plus the door the child picked. */
  const finish = (skipped: boolean, then: "result" | "again") => {
    const st = (rt.gameRef.current ?? game).state;
    stopExample();
    const source = signalKind();
    if (pending && (pending.source ?? source) !== source) {
      // the run and the door were played on different signal sources: never one round — the run is saved alone under
      // its own source, the door alone under the current one
      finishRound({
        child,
        game: "runner",
        source: pending.source ?? source,
        startedAt: pending.startedAt,
        practiceMs: pending.practiceMs,
        attempts: pending.attempts,
        stars: pending.stars,
        gate: summarizeGate([], false, true),
        choice: pending.choice ?? null,
        endedEarly: !pending.completed,
      });
      finishRound({
        child,
        game: "runner",
        source,
        startedAt: startedAt.current ?? new Date().toISOString(),
        practiceMs: st.practiceMs,
        attempts: [],
        stars: st.open ? 1 : 0,
        gate: summarizeGate(st.attempts, st.open, skipped),
        choice: { kind: "door", id: door.id, label: door.name },
        endedEarly: false,
      });
      if (then === "again") {
        showToast("บันทึกรอบนี้แล้ว เลือกประตูบานใหม่ได้เลย");
        onAgain();
      } else navigate("result");
      return;
    }
    finishRound({
      child,
      game: "runner",
      source,
      startedAt: pending?.startedAt ?? startedAt.current ?? new Date().toISOString(),
      practiceMs: (pending?.practiceMs ?? 0) + st.practiceMs,
      attempts: pending?.attempts ?? [],
      stars: (pending?.stars ?? 0) + (st.open ? 1 : 0),
      gate: summarizeGate(st.attempts, st.open, skipped),
      choice: { kind: "door", id: door.id, label: door.name },
      endedEarly: pending ? !pending.completed : false,
    });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกประตูบานใหม่ได้เลย");
      onAgain();
    } else navigate("result");
  };

  const restart = () => {
    stopExample();
    setAdultModel(false);
    setShowDone(false);
    startedAt.current = new Date().toISOString();
    rt.restart();
  };

  // one round = one signal source: switching demo <-> device mid-round starts the round again (nothing is mixed)
  useSourceGuard(restart);

  const is3d = mode.kind === "3d";
  const primary: PadButton | null = s.open
    ? { label: "ดูข้างหลังประตู", icon: "next", onClick: () => setShowDone(true) }
    : adultModelling
      ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
      : null;
  const target = { kind: "nasal" as const, threshold: thr };
  const lit = s.open ? DOTS : Math.floor(s.progress * DOTS + 1e-6);
  const moment: GameMoment = {
    line,
    word,
    air: "nose",
    playing: !playing ? null : adultModelling ? "adult" : "example",
    settling: s.phase === "settle",
    hearing: s.speaking && frame.valid,
    good: s.open,
    trouble: hasTrouble(frame.status),
    holdOn: !s.armed && frame.speaking,
    askListen: kind !== "none" && s.listens === 0 && !s.speaking && s.attempts.length === 0,
  };

  return (
    <GameScene
      title={`เปิด${door.name}`}
      stageClass={`stage--gate${s.open ? " is-open" : ""}`}
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <World3D kind="gate" door={door.id} tier={mode.tier} active={rt.paused === null} reduced={reduced} gameRef={rt.gameRef} frameRef={rt.frameRef} outfit={outfit} species={species} />
        ) : null
      }
      over={is3d ? null : <Gate2D s={s} door={door} />}
      moment={moment}
      count={s.open ? "เปิดแล้ว" : `ลูกบิดที่ ${lit + 1}`}
      countLabel={`ประตูเปิดแล้ว ${pct}%`}
      steps={Array.from({ length: DOTS }, (_, i) => ({ state: i < lit ? "done" : i === lit ? "now" : "next", label: `ลูกบิดที่ ${i + 1} ${i < lit ? "ติดแล้ว" : "ยังไม่ติด"}` }))}
      listen={{ label: s.listens > 0 ? "ฟังอีกครั้ง" : "ฟังคำ", icon: "speaker", onClick: listen, disabled: playing || s.open }}
      main={primary}
      skip={canSkip ? { label: "ข้าม", icon: "skip", onClick: () => finish(true, "result") } : null}
      rt={rt}
      onRetry={s.open ? null : retry}
      onRestart={restart}
      onFinish={() => finish(!s.open, "result")}
      onHome={() => navigate("home")}
      source={sourceNow}
      adult={{
        target,
        last: lastTry(s.attempts, target),
        facts: [
          ["ลองพูดที่สัญญาณใช้ได้", `${said.attempts} ครั้ง`],
          ["ถึงเกณฑ์ออกจมูกตามแผน", `${said.passed} ครั้ง`],
          ["ออกจมูกเฉลี่ย", fmtPct(said.meanNasal)],
          ...(pending ? [["รอบวิ่งก่อนหน้า", runNoteLine(pending.stars, ROUTE_LEGS, pending.completed)] as [string, string]] : []),
        ],
        notes: (
          <>
            <p className="check-sheet__why">
              คำอย่าง “มา” “นา” มีเสียงออกจมูกเป็นส่วนหนึ่งของการพูดอยู่แล้ว ด่านนี้จึงตั้งเป้าให้เสียงจมูก<strong>ถึงเกณฑ์</strong> ไม่ได้ให้ลดเสียงจมูกในทุกคำ
            </p>
            <p className="check-sheet__why">
              ประตูเปิดเมื่อพูดอยู่ในเกณฑ์รวม {GATE_OPEN_MS / 1000} วินาที (สะสม ไม่ลดลง) {door.name}เปลี่ยนแค่ภาพและสิ่งที่อยู่ข้างหลัง คำและเกณฑ์มาจากแผน ปุ่ม “ข้าม” ขึ้นเมื่อลองพูดครบ {GATE_SKIP_AFTER} ครั้ง อุปกรณ์หลุดหรือข้อมูลค้าง ประตูหยุดรอ ไม่นับเป็นความผิดของเด็ก
            </p>
          <p className="check-sheet__why">
              เสียงตัวอย่าง:{" "}
              {kind === "recording" ? "ไฟล์เสียงที่อัดไว้" : kind === "tts" ? "เสียงสังเคราะห์ภาษาไทยของเครื่อง (ชั่วคราว ควรแทนด้วยเสียงที่นักแก้ไขการพูดอัด)" : "เครื่องนี้ไม่มีเสียงภาษาไทย ให้ผู้ใหญ่พูดตัวอย่างแทน"}
            </p>
          </>
        ),
      }}
      done={
        showDone
          ? {
              pic: <RenderImg name={`door-${door.id}-open`} fallback={<DoorArt door={door} open />} />,
              title: "ประตูเปิดแล้ว!",
              text: `เสียงของหนูพามาถึง${door.behind.name}`,
              stars,
              actions: [
                { label: "เลือกประตูอีกบาน", icon: "refresh", onClick: () => finish(false, "again") },
                { label: "ดูสรุปรอบ", icon: "next", onClick: () => finish(false, "result") },
              ],
            }
          : null
      }
    />
  );
}

export function GateScreen() {
  const child = useActiveChild();
  const [doorId, setDoorId] = useState<DoorId | null>(null);
  const [round, setRound] = useState(0);
  // doors opened during this visit: the picker shows them open, with what was behind
  const [opened, setOpened] = useState<DoorId[]>([]);
  const markOpened = useCallback((id: DoorId) => setOpened((o) => (o.includes(id) ? o : [...o, id])), []);
  const door = doorById(doorId);
  if (!door) {
    const pending = getPendingRunner(child.id);
    return (
      <DoorPicker
        opened={opened}
        fromRun={pending !== null}
        onPick={(id) => {
          setDoorId(id);
          setRound((r) => r + 1);
        }}
        onBack={() => (pending ? saveRunOnly(child, pending) : navigate("home"))}
      />
    );
  }
  return <DoorRound key={round} door={door} onOpened={markOpened} onAgain={() => setDoorId(null)} />;
}
