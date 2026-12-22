import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BuddySays, BuddyScene, PauseCard, SCENE_WHO } from "../components/BuddyScene";
import { FriendPicture } from "../components/CallParts";
import { Icon } from "../components/Icon";
import { saveListenRound } from "../data/listenRound";
import { useActiveChild } from "../data/store";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { ListenGame } from "../logic/listen";
import { BuddyController } from "../three/buddy/buddyController";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import "../styles/lesson.css";

/**
 * #/listen — "ฟังแล้วแตะ": the bunny says a word, the child taps the picture heard. For days when the device check
 * cannot vouch for the device (decision 9): it reads no signal, so it saves a practice day and nothing else
 * (src/data/listenRound.ts). Rules live in src/logic/listen.ts (tested).
 */
export function ListenScreen() {
  const child = useActiveChild();
  const reduced = useReducedMotion();
  const [ctl] = useState(() => new BuddyController({ who: SCENE_WHO, loopModel: false, reduced }));
  const round = useRef({ startedAt: new Date().toISOString(), saved: false });
  const hasVoice = useSyncExternalStore(subscribeVoices, () => exampleKind("ปู") !== "none");

  const runtime = useGameRuntime(
    () => {
      round.current = { startedAt: new Date().toISOString(), saved: false };
      return new ListenGame();
    },
    (g, _frame, _now, dt) => {
      g.tick(dt);
      return g.view().done;
    },
  );
  const source = useSourceGuard(runtime.restart);
  const { gameRef, paused, ended } = runtime;
  const v = runtime.game.view();

  // one saved round per game played: at its end, or on leaving once a word was found
  const save = useRef<() => void>(() => {});
  useEffect(() => {
    save.current = () => {
      const now = gameRef.current?.view();
      if (!now || round.current.saved || now.found === 0) return;
      round.current.saved = true;
      saveListenRound({ child, source, startedAt: round.current.startedAt, practiceMs: now.practiceMs, endedEarly: !now.done });
    };
  });
  useEffect(() => {
    if (ended) save.current();
  }, [ended]);
  useEffect(() => () => save.current(), []);

  // the bunny says the word whenever the game asks for it
  const { sayId, phase } = v;
  const still = paused !== null || ended;
  const talking = phase === "say";
  useEffect(() => {
    const game = gameRef.current;
    if (!game || still || !talking) return undefined;
    const { word } = game.view().word;
    ctl.set({ state: "modelSpeaking", word, loopModel: false, hold: null });
    let live = true;
    const over = { mouth: false, voice: false };
    const finish = () => {
      if (live && over.mouth && over.voice) game.spoken(sayId);
    };
    const off = ctl.whenModelDone(() => {
      over.mouth = true;
      finish();
    });
    void playExample(word).then(() => {
      over.voice = true;
      finish();
    });
    return () => {
      live = false;
      off();
      stopExample();
    };
  }, [sayId, talking, still, ctl, gameRef]);
  useEffect(() => {
    if (phase === "found" || phase === "done") ctl.set({ state: "success" });
    else if (phase === "pick") ctl.set({ state: "idle" });
  }, [phase, sayId, ctl]);
  useEffect(() => {
    ctl.set({ reduced });
  }, [ctl, reduced]);

  const say = phase === "found" || phase === "done" ? "ใช่แล้ว เก่งมาก" : v.again ? "ฟังอีกทีนะ แล้วแตะรูปที่ได้ยิน" : "ฟังนะ แล้วแตะรูปที่ได้ยิน";

  return (
    <BuddyScene
      ctl={ctl}
      active={!still}
      reduced={reduced}
      title="ฟังแล้วแตะ"
      onBack={() => navigate("home")}
      modal={still}
      middle={
        <div className="lesson-dots listen-dots" role="img" aria-label={`ฟังแล้ว ${v.found} จาก ${v.total} คำ`}>
          {Array.from({ length: v.total }, (_, i) => (
            <span key={i} className={`lesson-dot${i < v.found ? " is-on" : ""}${i === v.found ? " is-next" : ""}`} />
          ))}
        </div>
      }
      right={
        <button type="button" className="world-btn" onClick={() => runtime.pause()} aria-label="พัก">
          <Icon name="pause" size={22} />
        </button>
      }
      bubble={
        <>
          <button type="button" className="scene-b__pic listen-hear" onClick={() => runtime.game.sayAgain()} aria-label="ฟังคำนี้อีกครั้ง" disabled={phase === "found"}>
            <Icon name={phase === "found" ? "check" : "speaker"} size={56} />
          </button>
          <span className="scene-b__word scene-b__word--md" lang="th">
            {phase === "found" || !hasVoice ? v.word.word : talking ? "ฟังนะ…" : "ตัวไหนนะ"}
          </span>
        </>
      }
      dock={
        <>
          <BuddySays text={say} />
          <div className="listen-cards" role="group" aria-label="แตะรูปที่ได้ยิน">
            {v.choices.map((c) => {
              const found = phase === "found" && c.id === v.word.id;
              return (
                <button key={c.id} type="button" className={`listen-card${found ? " is-found" : ""}${v.help && c.id === v.word.id && !found ? " is-help" : ""}`} onClick={() => runtime.game.tap(c.id)} aria-label={`รูป${c.word}`} aria-disabled={phase === "found"}>
                  <FriendPicture id={c.id} word={c.word} />
                </button>
              );
            })}
          </div>
          <p className="scene-b__note">
            <Icon name="info" size={14} />
            <span>{hasVoice ? "ผู้ใหญ่: เกมนี้ไม่ฟังไมค์และไม่วัดค่า · เล่นแล้ววันนี้นับว่าได้ฝึก" : `ผู้ใหญ่: เครื่องนี้ไม่มีเสียงภาษาไทย ช่วยอ่านคำว่า “${v.word.word}” ให้น้องฟังแทนนะ`}</span>
          </p>
        </>
      }
    >
      {ended ? (
        <div className="lesson-overlay" role="dialog" aria-modal="true" aria-labelledby="listen-done-title">
          <div className="lesson-overlay__card">
            <span className="lesson-overlay__star" aria-hidden="true">
              <Icon name="star" size={44} />
            </span>
            <h2 id="listen-done-title">ฟังครบทุกคำแล้ว เก่งมาก</h2>
            <p>วันนี้นับว่าได้ฝึกแล้ว · เกมนี้ไม่วัดค่าเสียง</p>
            <div className="lesson-overlay__row">
              <button type="button" className="btn btn--primary" onClick={() => navigate("home")} autoFocus>
                กลับหน้าแรก
              </button>
              <button type="button" className="btn btn--ghost" onClick={runtime.restart}>
                <Icon name="refresh" size={20} /> ฟังอีกรอบ
              </button>
            </div>
          </div>
        </div>
      ) : paused !== null ? (
        <PauseCard note="พักได้เลย ไม่มีอะไรถูกนับ" onResume={runtime.resume} onHome={() => navigate("home")} />
      ) : null}
    </BuddyScene>
  );
}

export default ListenScreen;
