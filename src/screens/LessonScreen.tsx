import { useEffect, useRef, useState } from "react";
import { AirCircle } from "../components/AirPicture";
import { BuddyScene, PauseCard, SCENE_WHO } from "../components/BuddyScene";
import { DemoVoice } from "../components/DemoPanel";
import { Icon } from "../components/Icon";
import { LessonAdultSheet, LessonDots, RatingSlip, WordImage } from "../components/LessonParts";
import { alertsStorageStatus, raiseStepBack } from "../data/alerts";
import { appendAttempt } from "../data/attempts";
import { RESEARCH_NOTE } from "../data/copy";
import { attemptDailyCheck } from "../data/dailyChecks";
import { lessonPlanOf } from "../data/lessonPlan";
import { findChild, getDB, useDB } from "../data/store";
import { SET_DONE_COPY } from "../lesson/curriculum/copy";
import { deviceVoiceExample, easierItemId, lessonItemRef, lessonScene, LessonSession, toNewAttempt, toStepBack, type LessonView } from "../lesson/session";
import { getItem } from "../lesson/words/wordBank";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playExample, stopExample } from "../lib/speech";
import { signalSource } from "../signal/mock";
import { BuddyController } from "../three/buddy/buddyController";
import type { AirHint, BuddyState } from "../three/buddy/buddyDrive";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";

/**
 * #/lesson — screen A “ครูพาพูด” (flow of design/mockups/A-lesson.html, look of Home since 29 ธ.ค. 2569).
 * The bunny says the word, the mic opens by itself, the bunny mirrors the child's voice (blue air = mouth, orange rings =
 * nasal resonance, peach mist = nasal air) while the round X-ray picture shows where this word's air should go. A dot fills
 * on every try the child dares. The adult's question stays optional; numbers and demo tools are behind the adult's button.
 * Logic lives in src/lesson/session (tested); this file only draws it.
 */
function buddyStateFor(v: LessonView): BuddyState {
  if (v.stage !== "playing") return "idle";
  switch (v.phase) {
    case "modelDemo":
    case "modelReplay":
      return "modelSpeaking";
    case "childTurn":
    case "awaitRating":
      return "listening";
    case "celebrate":
      return "success";
    case "hint":
      return "tryAgain";
    default:
      return "idle";
  }
}

/** Decision 1's condition: on a word with a nasal sound, orange at the nose is expected, never shown as a mistake. */
function airHintFor(v: LessonView): AirHint {
  const p = v.hint?.primary;
  if (p === "tooQuiet") return "quiet";
  if (v.resonance === "oral" && (p === "nasalResonanceHigh" || p === "nasalAirLeak")) return "nose";
  return null;
}

export function LessonScreen() {
  const db = useDB();
  const reduced = useReducedMotion();
  const childId = db.activeChildId;
  const [lessonId] = useState(() => `lesson-${Date.now().toString(36)}`);
  // read once: a plan saved in another tab applies from the next lesson, never in the middle of a set
  const [setting] = useState(() => lessonPlanOf(findChild(db, childId).plan));
  const [ctl] = useState(() => new BuddyController({ who: SCENE_WHO, word: getItem(setting.items[0])?.text ?? "ปู", source: "device", loopModel: false, reduced }));

  const runtime = useGameRuntime(
    () => {
      const src = signalSource();
      const mock = src.kind === "mock";
      const id = src.identity?.().deviceId ?? null;
      return new LessonSession(
        { childId, deviceId: id ?? (mock ? "mock-demo" : "device-unknown"), source: mock ? "mock" : "device", ...setting },
        {
          item: (itemId) => lessonItemRef(itemId),
          easierItem: easierItemId,
          example: deviceVoiceExample,
          onRecord: (r) => {
            try {
              appendAttempt(toNewAttempt(r, { lessonId, fw: src.identity?.().fw ?? null, dailyCheck: attemptDailyCheck(getDB(), childId, mock ? "demo" : "device", new Date()) }));
            } catch {
              // storage trouble never stops the lesson (the attempt log reports its own status)
            }
          },
          onAlert: (a) => {
            try {
              return raiseStepBack(toStepBack(a, { deviceId: id, lessonId })).ok && alertsStorageStatus().persisted;
            } catch {
              return false;
            }
          },
        },
        performance.now(),
      );
    },
    (s, frame, now) => {
      s.tick(frame, now);
    },
  );
  const session = runtime.game;
  const [adult, setAdult] = useState(false);
  const adultBtn = useRef<HTMLButtonElement>(null);
  const openAdult = () => {
    runtime.pause();
    setAdult(true);
  };
  const closeAdult = () => {
    setAdult(false);
    runtime.resume();
  };
  // focus goes back to the button once the header can be reached again; the sheet may also have been scrolled
  const wasAdult = useRef(false);
  useEffect(() => {
    if (wasAdult.current && !adult) adultBtn.current?.focus();
    wasAdult.current = adult;
    window.scrollTo({ top: 0 });
  }, [adult]);

  // leaving keeps the try that still waits for the adult's button. Hiding counts as leaving: a phone may never wake the
  // page again. (A pause by the button keeps it waiting.)
  const { gameRef } = runtime;
  useEffect(() => {
    const leave = () => gameRef.current?.leave(performance.now());
    const onHide = () => {
      if (document.visibilityState === "hidden") leave();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [gameRef]);
  // the signal changed between demo and device: what was said belongs to the old one, and the lesson starts again
  useSourceGuard(() => {
    setAdult(false);
    gameRef.current?.leave(performance.now());
    runtime.restart();
  });
  const v = session.view();

  // The buddy follows the lesson: one set() per change of stage / phase / word. On the buddy's turn the child's turn
  // opens only after both the mouth timeline and the voice have ended (decision 6: the mic never hears the example);
  // a token keeps a late callback from an earlier word from opening the mic early.
  const modelToken = useRef(0);
  const modelKey = `${v.stage}|${v.phase}|${v.itemId}`;
  useEffect(() => {
    const now = session.view();
    const state = buddyStateFor(now);
    const word = now.word;
    ctl.set({ state, word, hint: airHintFor(now), loopModel: false, hold: null });
    if (state !== "modelSpeaking") return undefined;
    const token = ++modelToken.current;
    const ended = { anim: false, voice: false };
    const finish = () => {
      if (token === modelToken.current && ended.anim && ended.voice) session.modelDone(performance.now());
    };
    const off = ctl.whenModelDone(() => {
      ended.anim = true;
      finish();
    });
    void playExample(word).then(() => {
      ended.voice = true;
      finish();
    });
    return () => {
      off();
      stopExample();
    };
  }, [modelKey, ctl, session]);

  useEffect(() => {
    ctl.set({ reduced });
  }, [ctl, reduced]);

  // pausing (button or hidden tab) silences the example too
  useEffect(() => {
    if (runtime.paused !== null) stopExample();
  }, [runtime.paused]);

  useEffect(() => () => stopExample(), []);

  const now = () => performance.now();
  const threshold = lessonItemRef(v.itemId)?.threshold;
  const target = v.resonance === "nasal" ? { kind: "nasal" as const, threshold: 60 } : { kind: "oral" as const, threshold: threshold && threshold.maxNasalance < 100 ? 100 - threshold.maxNasalance : 70 };
  const secs = v.ratingLeftMs !== null ? Math.ceil(v.ratingLeftMs / 1000) : null;
  const mock = signalSource().kind === "mock";
  const scene = lessonScene(v);
  const paused = runtime.paused !== null;
  const rating = v.stage === "playing" && v.phase === "awaitRating";

  return (
    <BuddyScene
      ctl={ctl}
      active={!paused}
      reduced={reduced}
      title="ครูพาพูด"
      onBack={() => navigate("home")}
      modal={adult}
      onCloseSheet={adult ? closeAdult : undefined}
      say={`${scene.label} ${scene.say}`}
      right={
        <>
          <button ref={adultBtn} type="button" className="scene-b__adult" onClick={adult ? closeAdult : openAdult} aria-expanded={adult} aria-label={adult ? "ปิดหน้าผู้ใหญ่" : "ผู้ใหญ่ (พักบทเรียน)"}>
            <span aria-hidden="true">
              <Icon name="user" size={20} />
            </span>
            ผู้ใหญ่
          </button>
          {adult ? null : (
            <button type="button" className="scene-b__back" onClick={() => runtime.pause()} aria-label="พัก">
              <Icon name="pause" size={22} />
            </button>
          )}
        </>
      }
      beside={<AirCircle picture={scene.picture} share={scene.picture === "smile" ? null : 1} tone={adult ? "calm" : scene.tone} badge={adult ? null : scene.badge} hint={scene.hint} label={scene.hint ?? scene.label} />}
      pad={
        <>
          <p className="scene-pad__label">{scene.label}</p>
          <div className="lesson-pad__word">
            <WordImage word={scene.word} emoji={scene.word === v.word ? getItem(v.itemId)?.pic : undefined} />
            <p className={`scene-pad__word${[...scene.word].length > 6 ? " scene-pad__word--long" : ""}`} lang="th">
              {scene.word}
            </p>
          </div>
          <p className="scene-pad__say">{scene.say}</p>
          <LessonDots filled={v.spokenInSet} size={v.setSize} />
          <div className="lesson-pad__row">
            <button type="button" onClick={() => session.listenAgain(now())} disabled={v.phase !== "childTurn" || v.speaking} aria-label={`ฟังคำว่า ${v.word} อีกครั้ง`}>
              <Icon name="speaker" size={24} /> ฟังอีกครั้ง
            </button>
            <button type="button" onClick={() => session.skip(now())} aria-label="ข้ามคำนี้">
              <Icon name="skip" size={24} /> ข้าม
            </button>
          </div>
          <p className="scene-pad__note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
        </>
      }
      slip={
        <>
          {rating ? <RatingSlip word={v.word} seconds={secs} onRate={(r) => session.rate(r, now())} onSkip={() => session.noRating(now())} /> : null}
          {mock ? <DemoVoice target={target} hidden={rating} /> : null}
        </>
      }
      sheet={adult ? <LessonAdultSheet v={v} mock={mock} target={target} onClose={closeAdult} /> : null}
    >
      {v.stage !== "playing" ? (
        <div className="lesson-overlay" role="dialog" aria-modal="true" aria-labelledby="lesson-overlay-title">
          <div className="lesson-overlay__card">
            <span className="lesson-overlay__star" aria-hidden="true">
              <Icon name="star" size={44} />
            </span>
            <h2 id="lesson-overlay-title">{v.stage === "setBreak" ? SET_DONE_COPY : "วันนี้พูดครบทุกชุดแล้ว เก่งมาก"}</h2>
            <p>
              ชุดที่ {v.setNo} จาก {v.setsPerDay} · วันนี้พูดไป {v.spokenToday} ครั้ง
            </p>
            <div className="lesson-overlay__row">
              {v.stage === "setBreak" ? (
                <button type="button" className="btn btn--primary" onClick={() => session.continueAfterBreak(now())} autoFocus>
                  <Icon name="play" size={20} /> ไปชุดต่อไป
                </button>
              ) : null}
              <button type="button" className={`btn ${v.stage === "setBreak" ? "btn--ghost" : "btn--primary"}`} onClick={() => navigate("home")} autoFocus={v.stage === "dayDone"}>
                {v.stage === "setBreak" ? "พักก่อน" : "กลับหน้าแรก"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {paused && !adult && v.stage === "playing" ? <PauseCard note="ตอนพัก ไมค์ไม่ฟัง และไม่มีอะไรถูกนับ" onResume={runtime.resume} onHome={() => navigate("home")} /> : null}
    </BuddyScene>
  );
}

export default LessonScreen;
