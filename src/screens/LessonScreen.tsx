import { useEffect, useRef, useState } from "react";
import { DemoPanel } from "../components/DemoPanel";
import { Icon } from "../components/Icon";
import { alertsStorageStatus, raiseStepBack } from "../data/alerts";
import { appendAttempt } from "../data/attempts";
import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { attemptDailyCheck } from "../data/dailyChecks";
import { lessonPlanOf } from "../data/lessonPlan";
import { findChild, getDB, useDB } from "../data/store";
import { SET_DONE_COPY } from "../lesson/curriculum/copy";
import { CELEBRATE_COPY, clusterNote, HINT_COPY, PARENT_NO_RATING_LABEL, STEP_BACK_COPY, VALUES_ONLY_COPY } from "../lesson/flow/copy";
import type { HintReason } from "../lesson/flow/types";
import { deviceVoiceExample, easierItemId, lessonItemRef, LessonSession, toNewAttempt, toStepBack, type LessonView } from "../lesson/session";
import { getItem } from "../lesson/words/wordBank";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playExample, stopExample } from "../lib/speech";
import { signalSource } from "../signal/mock";
import { BuddyController } from "../three/buddy/buddyController";
import type { AirHint, BuddyState } from "../three/buddy/buddyDrive";
import { BUDDY_LOOKS } from "../three/buddy/buddyLook";
import { wordInfo } from "../three/buddy/buddyScript";
import { BuddyStage } from "../three/buddy/BuddyStage";
import { WordPicture } from "../three/buddy/WordPicture";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import "./BuddyLabScreen.css";
import "../styles/lesson.css";

/**
 * #/lesson — screen A “ครูพาพูด” (design/mockups/A-lesson.html, approved 21 ธ.ค. 2569).
 * The buddy says the word, the mic opens by itself, the buddy mirrors the child's voice (blue air = mouth,
 * orange rings = nasal resonance, peach mist = nasal air), the bar moves on every try the child dares, and the adult's
 * button stays optional in its own column. Logic lives in src/lesson/session (tested); this file only draws it.
 */
const WHO = "bunny" as const;

const ADULT_HINT: Record<HintReason, string> = {
  tooQuiet: "เสียงเบาเกินขั้นต่ำ ไม่นับครั้งนี้",
  tooLoud: "เสียงล้น ไม่นับครั้งนี้",
  noSignal: "ไม่มีค่าจากเครื่อง ไม่นับครั้งนี้",
  parentNotLike: "ผู้ใหญ่กดว่ายังไม่เหมือนตัวอย่าง",
  nasalAirLeak: "ลมรั่วออกจมูกเกินเกณฑ์",
  nasalResonanceHigh: "เสียงขึ้นจมูกเกินเกณฑ์ของคำนี้",
  nasalResonanceLow: "เสียงขึ้นจมูกน้อยกว่าเกณฑ์ของคำนี้",
};

const OUTCOME_LABEL = {
  pass: "ผ่าน (ค่าอยู่ในเกณฑ์ และผู้ใหญ่ฟังแล้วเหมือนตัวอย่าง)",
  valuesOnly: "ค่าอยู่ในเกณฑ์ ยังไม่มีผู้ใหญ่ฟัง (ไม่นับเป็นผ่าน)",
  notYet: "ยังไม่ผ่าน",
  unusable: "สัญญาณใช้ไม่ได้ ไม่นับ",
} as const;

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

/** One short line from the buddy, read aloud by screen readers. */
function buddyLine(v: LessonView, name: string): string {
  if (v.stage === "setBreak") return `${name}: ${SET_DONE_COPY}`;
  if (v.stage === "dayDone") return `${name}: วันนี้พูดครบทุกชุดแล้ว เก่งมาก`;
  switch (v.phase) {
    case "modelDemo":
    case "modelReplay":
      return `${name}: ฟังนะ… ${v.word}`;
    case "childTurn":
      return v.speaking ? "กำลังฟัง…" : `${name}: ตาหนูแล้ว พูดว่า ${v.word}`;
    case "awaitRating":
      return v.speaking ? "กำลังฟัง…" : `${name}: พูดแล้ว! จะพูดอีกครั้งก็ได้นะ`;
    case "celebrate":
      return `${name}: ${CELEBRATE_COPY}`;
    case "valuesOnlyAck":
      return `${name}: ${VALUES_ONLY_COPY}`;
    case "hint":
      return `${name}: ${v.hint ? HINT_COPY[v.hint.primary] : "ฟังอีกทีนะ"}`;
    case "stepBack":
      return `${name}: ${STEP_BACK_COPY}`;
    default:
      return `${name}: ฟังแล้วพูดตามนะ`;
  }
}

function dockLabel(v: LessonView): string {
  if (v.phase === "modelDemo" || v.phase === "modelReplay") return "ฟังก่อนนะ";
  if (v.phase === "childTurn" || v.phase === "awaitRating") return v.speaking ? "กำลังฟัง…" : "ตาหนูพูด!";
  if (v.phase === "celebrate") return "เก่งมาก!";
  return "ฟังอีกทีนะ";
}

function Dots({ filled, size }: { filled: number; size: number }) {
  return (
    <div className="lesson-dots" role="img" aria-label={`ครั้งที่ ${Math.min(filled, size)} จาก ${size} ในชุดนี้`}>
      {Array.from({ length: size }, (_, i) => (
        <span key={i} className={`lesson-dot${i < filled ? " is-on" : ""}${i === filled && filled < size ? " is-next" : ""}`} />
      ))}
    </div>
  );
}

export function LessonScreen() {
  const db = useDB();
  const reduced = useReducedMotion();
  const childId = db.activeChildId;
  const [lessonId] = useState(() => `lesson-${Date.now().toString(36)}`);
  const look = BUDDY_LOOKS[WHO];
  // read once: a plan saved in another tab applies from the next lesson, never in the middle of a set
  const [setting] = useState(() => lessonPlanOf(findChild(db, childId).plan));
  const [ctl] = useState(() => new BuddyController({ who: WHO, word: getItem(setting.items[0])?.text ?? "ปู", source: "device", loopModel: false, reduced }));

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
    gameRef.current?.leave(performance.now());
    runtime.restart();
  });
  const v = session.view();
  const bState = buddyStateFor(v);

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
  const item = getItem(v.itemId);
  const picture = wordInfo(v.word)?.picture;
  const threshold = lessonItemRef(v.itemId)?.threshold;
  const note = clusterNote(v.word);
  const rating = v.phase === "awaitRating";
  const secs = v.ratingLeftMs !== null ? Math.ceil(v.ratingLeftMs / 1000) : null;
  const mock = signalSource().kind === "mock";

  return (
    <div className={`kid-screen buddy-lab lesson${reduced ? " is-reduced" : ""}`}>
      <div className="buddy-lab__frame">
        <header className="buddy-lab__bar">
          <button type="button" className="world-btn" onClick={() => navigate("home")} aria-label="กลับหน้าหลัก">
            <Icon name="back" size={22} />
          </button>
          <h1 className="buddy-lab__title">ครูพาพูด</h1>
          <button type="button" className="world-btn lesson__pause" onClick={() => runtime.pause()} aria-label="พัก">
            <Icon name="pause" size={22} />
          </button>
        </header>

        <div className="buddy-lab__grid">
          <div className="buddy-lab__play">
            <Dots filled={v.spokenInSet} size={v.setSize} />
            <section className={`buddy-stage buddy-stage--${bState}`} aria-label={`${look.name} ยืนข้างหนู`}>
              <BuddyStage ctl={ctl} who={WHO} force2d={false} active={runtime.paused === null} />
              <div className={`buddy-bubble buddy-bubble--${bState}`}>
                <div className="buddy-bubble__main">
                  <span className="buddy-bubble__pic">
                    {picture ? <WordPicture id={picture} size={56} /> : <span className="lesson-emoji" aria-hidden="true">{item?.pic}</span>}
                  </span>
                  <span className="buddy-bubble__word" lang="th">
                    {v.word}
                  </span>
                </div>
              </div>
            </section>

            <div className={`buddy-dock buddy-dock--${bState}`}>
              <p className={`buddy-cap buddy-cap--${bState}`} role="status" aria-live="polite">
                <span>{buddyLine(v, look.name)}</span>
              </p>
              <div className="buddy-dock__side">
                <button type="button" className="buddy-round" onClick={() => session.listenAgain(now())} disabled={v.phase !== "childTurn" || v.speaking} aria-label={`ฟังคำว่า ${v.word} อีกครั้ง`}>
                  <Icon name="speaker" size={26} />
                </button>
                <span aria-hidden="true">ฟังอีกครั้ง</span>
              </div>
              <div className="buddy-dock__main">
                <span className="buddy-mic lesson-mic" aria-hidden="true">
                  <Icon name={bState === "success" ? "star" : v.listening ? "mic" : "ear"} size={40} />
                </span>
                <span className="buddy-dock__label">{dockLabel(v)}</span>
              </div>
              <div className="buddy-dock__side">
                <button type="button" className="buddy-round" onClick={() => session.skip(now())} aria-label="ข้ามคำนี้">
                  <Icon name="skip" size={26} />
                </button>
                <span aria-hidden="true">ข้าม</span>
              </div>
            </div>
          </div>

          <aside className="buddy-panel lesson-adult" aria-label="สำหรับผู้ใหญ่">
            <h2 className="buddy-panel__title">สำหรับผู้ใหญ่</h2>
            <p className="lesson-adult__source">{mock ? "โหมดสาธิต · สัญญาณจำลอง (ไม่ใช่ข้อมูลจริง)" : "อุปกรณ์จริง"}</p>

            <section className="lesson-rate" aria-label="น้องพูดเหมือนตัวอย่างไหม">
              <h3 className="buddy-panel__sub">น้องพูดเหมือนตัวอย่างไหม</h3>
              <div className="lesson-rate__row">
                <button type="button" className="btn btn--primary btn--sm" disabled={!rating} onClick={() => session.rate("like", now())}>
                  <Icon name="check" size={18} /> เหมือนตัวอย่าง
                </button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={!rating} onClick={() => session.rate("notLike", now())}>
                  ไม่เหมือนตัวอย่าง
                </button>
              </div>
              <button type="button" className="lesson-rate__skip" disabled={!rating} onClick={() => session.noRating(now())}>
                {PARENT_NO_RATING_LABEL}
              </button>
              <p className="buddy-panel__note">
                {rating && secs !== null ? `กดหรือไม่กดก็ได้ ปิดเองใน ${secs} วินาที` : "กดหรือไม่กดก็ได้ ไม่กดจะนับเป็นค่าที่เครื่องวัดอย่างเดียว ไม่นับเป็นผ่าน"}
              </p>
              {note ? <p className="buddy-panel__note">{note}</p> : null}
            </section>

            <dl className="buddy-readout lesson-facts">
              <div>
                <dt>คำนี้</dt>
                <dd>
                  {v.word} · {v.resonance === "nasal" ? "มีเสียงจมูก" : "คำปาก (ไม่มีเสียงจมูก)"}
                </dd>
              </div>
              <div>
                <dt>เกณฑ์ของคำนี้</dt>
                <dd>{threshold && threshold.maxNasalance < 100 ? `เสียงขึ้นจมูกไม่เกิน ${threshold.maxNasalance}%` : "ไม่มีเกณฑ์ค่าอัตโนมัติ ผู้ใหญ่ฟังตัดสิน"}</dd>
              </div>
              <div>
                <dt>ชุดนี้</dt>
                <dd>
                  ครั้งที่ {Math.min(v.spokenInSet, v.setSize)} จาก {v.setSize} · ชุดที่ {v.setNo} จาก {v.setsPerDay}
                </dd>
              </div>
              <div>
                <dt>ยังไม่ผ่านติดกัน</dt>
                <dd>
                  {v.notPassedStreak} จาก {v.stepBackAfter} (ครบแล้วไปฝึกคำที่ง่ายกว่าก่อน และบันทึกไว้ให้หมอดู)
                </dd>
              </div>
              <div>
                <dt>ครั้งล่าสุด</dt>
                <dd>
                  {v.lastOutcome ? OUTCOME_LABEL[v.lastOutcome] : "–"}
                  {v.lastValues?.nasalance != null && v.lastOutcome !== "unusable" ? ` · เสียงขึ้นจมูก ${Math.round(v.lastValues.nasalance)}%` : ""}
                </dd>
              </div>
              {v.hint ? (
                <div>
                  <dt>คำใบ้ที่น้องเห็น</dt>
                  <dd>{v.hint.reasons.map((r) => ADULT_HINT[r]).join(" · ")}</dd>
                </div>
              ) : null}
            </dl>

            {v.alerts.length > 0 ? (
              <ul className="lesson-alerts" aria-label="ที่บันทึกไว้ให้หมอ">
                {v.alerts.map((a) => (
                  <li key={`${a.itemId}-${a.at}`}>
                    {a.saved ? "แจ้งหมอแล้ว ดูได้ในแดชบอร์ด" : "บันทึกให้หมอในเครื่องนี้ไม่ได้ ช่วยบอกหมอเองนะ"}: “{lessonItemRef(a.itemId)?.word ?? a.itemId}” ค่ายังไม่อยู่ในเกณฑ์ หรือผู้ใหญ่ฟังแล้วยังไม่เหมือนตัวอย่าง {a.streak} ครั้งติดกัน
                    {a.toItemId ? ` จึงไปฝึก “${lessonItemRef(a.toItemId)?.word ?? a.toItemId}” ก่อน` : " ไม่มีคำที่ง่ายกว่านี้ จึงฝึกคำเดิมต่อ"}
                    {a.source === "mock" ? " (โหมดสาธิต)" : ""}
                  </li>
                ))}
              </ul>
            ) : null}

            {/* decision 14: the demo tools live with the adult, never on the child's side */}
            <DemoPanel target={v.resonance === "nasal" ? { kind: "nasal", threshold: 60 } : { kind: "oral", threshold: threshold && threshold.maxNasalance < 100 ? 100 - threshold.maxNasalance : 70 }} />

            <ul className="buddy-legend lesson-legend">
              <li>
                <span className="lesson-swatch lesson-swatch--mouth" aria-hidden="true" />
                <span>
                  <b>ลมออกปาก</b> สีฟ้า
                </span>
              </li>
              <li>
                <span className="lesson-swatch lesson-swatch--ring" aria-hidden="true" />
                <span>
                  <b>เสียงขึ้นจมูก</b> วงสีส้ม (คำที่มีเสียงจมูก มีวงส้มเป็นเรื่องปกติ)
                </span>
              </li>
              <li>
                <span className="lesson-swatch lesson-swatch--mist" aria-hidden="true" />
                <span>
                  <b>ลมรั่วทางจมูก</b> หมอกสีพีช
                </span>
              </li>
            </ul>

            {v.aiWarning ? <p className="buddy-panel__note lesson-adult__warn">{v.aiWarning}</p> : null}
            <p className="buddy-panel__note">
              <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE}
            </p>
          </aside>
        </div>
      </div>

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

      {runtime.paused !== null && v.stage === "playing" ? (
        <div className="lesson-overlay" role="dialog" aria-modal="true" aria-labelledby="lesson-pause-title">
          <div className="lesson-overlay__card">
            <h2 id="lesson-pause-title">พักก่อนนะ</h2>
            <p>ตอนพัก ไมค์ไม่ฟัง และไม่มีอะไรถูกนับ</p>
            <div className="lesson-overlay__row">
              <button type="button" className="btn btn--primary" onClick={() => runtime.resume()} autoFocus>
                <Icon name="play" size={20} /> เล่นต่อ
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate("home")}>
                กลับหน้าแรก
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default LessonScreen;
