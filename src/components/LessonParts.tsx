import type { ReactNode } from "react";
import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { clusterNote, PARENT_NO_RATING_LABEL, PARENT_RATING_LABEL } from "../lesson/flow/copy";
import type { HintReason, ParentRating } from "../lesson/flow/types";
import { lessonItemRef, type LessonView } from "../lesson/session";
import { DEMO_PRESETS, isPreset } from "../signal/demoPanel";
import { mockSource, useMockParams } from "../signal/mock";
import { wordInfo } from "../three/buddy/buddyScript";
import { WordPicture } from "../three/buddy/WordPicture";
import { CompareLegend, CompareRow, Sheet } from "./CheckParts";
import { DemoPanel } from "./DemoPanel";
import { Icon } from "./Icon";
import { RenderImg } from "./RenderImg";

export type DemoTarget = { kind: "oral" | "nasal"; threshold: number };

/** Words that have a picture in the island's own 3D look; the others keep the word bank's picture. */
const WORD_RENDER: Record<string, string> = { ปู: "friend-crab", ปลา: "friend-fish", เต่า: "friend-turtle", แมว: "pet-kitten" };

export function WordImage({ word, emoji }: { word: string; emoji: string | undefined }) {
  const drawn = wordInfo(word)?.picture;
  const flat = drawn ? <WordPicture id={drawn} size={120} /> : emoji ? <span className="word-image__emoji">{emoji}</span> : null;
  const render = WORD_RENDER[word];
  if (!render && !flat) return null;
  return (
    <span className="word-image" aria-hidden="true">
      {render ? <RenderImg key={render} name={render} fallback={flat} /> : flat}
    </span>
  );
}

/** Decision 4: one dot per try the child dares in this set (retries fill a dot too). */
export function LessonDots({ filled, size }: { filled: number; size: number }) {
  return (
    <div className="lesson-dots" role="img" aria-label={`พูดแล้ว ${Math.min(filled, size)} จาก ${size} ครั้งในชุดนี้`}>
      {Array.from({ length: size }, (_, i) => (
        <span key={i} className={`lesson-dot${i < filled ? " is-on" : ""}${i === filled && filled < size ? " is-next" : ""}`} />
      ))}
    </div>
  );
}

/** Decision 7: the adult may say whether it sounded like the example. It never holds the child and closes by itself. */
export function RatingSlip({ word, seconds, onRate, onSkip }: { word: string; seconds: number | null; onRate: (r: ParentRating) => void; onSkip: () => void }) {
  const note = clusterNote(word);
  return (
    <section className="lesson-slip" aria-label="สำหรับผู้ใหญ่: น้องพูดเหมือนตัวอย่างไหม">
      <p className="lesson-slip__who">
        <Icon name="user" size={18} /> สำหรับผู้ใหญ่
      </p>
      <h2>น้องพูดเหมือนตัวอย่างไหม</h2>
      <div className="lesson-slip__row">
        <button type="button" onClick={() => onRate("like")}>
          {PARENT_RATING_LABEL.like}
        </button>
        <button type="button" onClick={() => onRate("notLike")}>
          {PARENT_RATING_LABEL.notLike}
        </button>
      </div>
      <div className="lesson-slip__foot">
        <span>{seconds !== null ? `ไม่กดก็ได้ ปิดเองใน ${seconds} วินาที` : "ไม่กดก็ได้"}</span>
        <button type="button" onClick={onSkip}>
          {PARENT_NO_RATING_LABEL}
        </button>
      </div>
      {note ? <p className="lesson-slip__note">{note}</p> : null}
    </section>
  );
}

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

export function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function DemoPresets() {
  const params = useMockParams();
  return (
    <div className="check-demo">
      <span className="check-demo__label" id="lesson-demo-label">
        โหมดสาธิต: ให้เสียงครั้งต่อไปเป็น
      </span>
      <div className="seg seg--wrap" role="group" aria-labelledby="lesson-demo-label">
        {DEMO_PRESETS.map((p) => (
          <button key={p.id} type="button" className="seg__btn" aria-pressed={isPreset(params, p)} onClick={() => mockSource.setParams(p.set)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Behind the adult's button: the word's numbers, what was saved for the clinician, and (demo only) the simulated signal. */
export function LessonAdultSheet({ v, mock, target, onClose }: { v: LessonView; mock: boolean; target: DemoTarget; onClose: () => void }) {
  const max = lessonItemRef(v.itemId)?.threshold.maxNasalance ?? 100;
  const goal = max < 100 ? max : null;
  const nasal = v.lastValues?.nasalance != null && v.lastOutcome !== "unusable" ? Math.round(v.lastValues.nasalance) : null;
  return (
    <Sheet title={`คำว่า “${v.word}”`} modal onClose={onClose}>
      <p className="check-sheet__why">{mock ? "โหมดสาธิต · สัญญาณจำลอง (ไม่ใช่ข้อมูลจริง)" : "อุปกรณ์จริง"} · ตอนนี้พักอยู่ ไมค์ไม่ฟัง และไม่มีอะไรถูกนับ</p>
      {nasal !== null ? (
        <div className="check-compare">
          <CompareRow word="ล่าสุด" nasal={nasal} goal={goal} note={`เสียงออกจมูก ${nasal}%${goal !== null ? ` · ไม่ควรเกิน ${goal}%` : ""}`} />
          <CompareLegend goal={goal !== null ? "เส้นที่ไม่ควรเกิน" : null} />
        </div>
      ) : null}
      <dl className="lesson-facts">
        <Fact name="ครั้งล่าสุด">{v.lastOutcome ? OUTCOME_LABEL[v.lastOutcome] : "ยังไม่ได้พูด"}</Fact>
        {v.hint ? <Fact name="คำใบ้ที่น้องเห็น">{v.hint.reasons.map((r) => ADULT_HINT[r]).join(" · ")}</Fact> : null}
        <Fact name="ชนิดของคำ">{v.resonance === "nasal" ? "มีเสียงจมูก" : "คำปาก (ไม่มีเสียงจมูก)"}</Fact>
        <Fact name="เกณฑ์ของคำนี้">{goal !== null ? `เสียงขึ้นจมูกไม่เกิน ${goal}%` : "ไม่มีเกณฑ์ค่าอัตโนมัติ ผู้ใหญ่ฟังตัดสิน"}</Fact>
        <Fact name="ชุดนี้">
          ครั้งที่ {Math.min(v.spokenInSet, v.setSize)} จาก {v.setSize} (ชุดที่ {v.setNo} จาก {v.setsPerDay})
        </Fact>
        <Fact name="ยังไม่ผ่านติดกัน">
          {v.notPassedStreak} จาก {v.stepBackAfter} ครั้ง
        </Fact>
      </dl>
      <p className="check-sheet__foot">ครบ {v.stepBackAfter} ครั้งจะไปฝึกคำที่ง่ายกว่าก่อน และบันทึกไว้ให้หมอดู</p>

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

      {mock ? <DemoPresets /> : null}
      <button type="button" className="pad__go" onClick={onClose}>
        <Icon name="play" size={20} /> เล่นต่อ
      </button>

      <details className="check-sheet__source">
        <summary>สีของลมรอบกระต่ายหมายถึงอะไร</summary>
        <ul className="lesson-legend">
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
        <p className="check-sheet__why">ภาพเอ็กซเรย์เป็นตัวอย่างให้ทำตาม ไม่ใช่ค่าที่วัดได้จากน้อง</p>
      </details>
      <details className="check-sheet__source">
        <summary>{mock ? "แถบเลื่อนและตัวเลือกสาธิตเพิ่ม" : "แหล่งสัญญาณ"}</summary>
        <DemoPanel target={target} />
      </details>

      {v.aiWarning ? <p className="check-sheet__foot">{v.aiWarning}</p> : null}
      <p className="check-sheet__foot">
        <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE}
      </p>
    </Sheet>
  );
}
