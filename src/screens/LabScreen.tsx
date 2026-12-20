import { useEffect, useId, useRef, useState } from "react";
import { SourceSwitch } from "../components/CallParts";
import { DemoPanel } from "../components/DemoPanel";
import { Icon } from "../components/Icon";
import { useGameLoop, useOnHidden } from "../lib/hooks";
import { hrefFor } from "../lib/router";
import { CRITERIA_NOTE, fmtNum, LAB_DISCLAIMER, reasonLines, TYPE_LABEL, verdict } from "../lab/copy";
import { csvFileName, RAW_COLUMNS, rawCsv, SUMMARY_COLUMNS, summaryCsv } from "../lab/csv";
import { labStore, useLab } from "../lab/labStore";
import {
  activeTake,
  addTake,
  advance,
  clampConfig,
  clampCriteria,
  confirmFitted,
  createSession,
  DEFAULT_CONFIG,
  FITTINGS_MAX,
  FITTINGS_MIN,
  goTo,
  planSteps,
  testerCodeError,
  type NewTake,
} from "../lab/protocol";
import { pollingFeed, TakeCollector } from "../lab/recorder";
import { MAX_PER_TYPE, sentenceById, sentencesFor, type SentenceType } from "../lab/sentences";
import { LAB_STORAGE_KEY } from "../lab/storage";
import { summarize, takeStats, type LabSummary } from "../lab/summary";
import type { Criteria, LabConfig, LabSession, SourceKind } from "../lab/types";
import { mockSource, signalSource, useConnection, useSignalSource } from "../signal/mock";
import type { SignalSource } from "../signal/types";
import "../styles/lab.css";

/**
 * ห้องแล็บ (#/lab) — เครื่องมือทดสอบความแม่นของเครื่องสำหรับผู้ใหญ่ในทีม ก่อนให้เด็กเล่น (brief ข้อ 4.10)
 * ไม่มีเมนูไหนลิงก์มาที่นี่ เปิดได้จากที่อยู่ #/lab เท่านั้น · ไม่อัดเสียง เก็บแค่ตัวเลขจากอุปกรณ์ + รหัสผู้ทดสอบ
 */

/** A take stops by itself after this long. */
const MAX_TAKE_MS = 20_000;
/** A sample older than this is "no new data". */
const STALE_MS = 600;

const fmt1 = (v: number | null) => (v === null ? "—" : v.toFixed(1));

function newId(prefix: string): string {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const sourceKindOf = (src: SignalSource): SourceKind => (src.kind === "mock" ? "demo" : "device");

/* ---------- small parts ---------- */

/** A number input that keeps what is being typed, commits valid numbers, and pulls the value into range on blur. */
function NumberField(props: { label: string; hint?: string; value: number; min: number; max?: number; step?: number; integer?: boolean; onCommit: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  const [text, setText] = useState(String(props.value));
  const [prev, setPrev] = useState(props.value);
  if (prev !== props.value) {
    setPrev(props.value);
    setText(String(props.value));
  }
  return (
    <label className="field lab-num" htmlFor={id}>
      <span className="field__label">{props.label}</span>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="decimal"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={text}
        disabled={props.disabled}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(v)) props.onCommit(v);
        }}
        onBlur={() => {
          const v = Number(text);
          if (text.trim() === "" || !Number.isFinite(v)) {
            setText(String(props.value));
            return;
          }
          const inRange = Math.min(props.max ?? Infinity, Math.max(props.min, props.integer ? Math.round(v) : v));
          setText(String(inRange));
          if (inRange !== props.value) props.onCommit(inRange);
        }}
      />
      {props.hint ? <span className="field__hint">{props.hint}</span> : null}
    </label>
  );
}

function SourceBadge({ kind }: { kind: SourceKind }) {
  return kind === "demo" ? <span className="badge badge--demo">เดโม · ไม่ใช่ค่าจริง</span> : <span className="badge badge--ok">อุปกรณ์จริง</span>;
}

function TypeTag({ type }: { type: SentenceType }) {
  return (
    <span className={`lab-type lab-type--${type}`}>
      <Icon name={type === "oral" ? "mouth" : "nose"} size={16} />
      {TYPE_LABEL[type]}
    </span>
  );
}

/** What the active source says right now; while recording, also what this take has collected. */
function LiveMeter({ recording }: { recording: (nowMs: number) => { ms: number; rows: number; speech: number } | null }) {
  // the frame's timestamp (same clock as SignalSample.t) drives one render per frame
  const [now, setNow] = useState(0);
  useGameLoop((t) => setNow(t), true);
  const src = signalSource();
  const conn = src.connection();
  const s = src.latest();
  const fresh = s !== null && conn === "connected" && now - s.t < STALE_MS;
  const pct = fresh && Number.isFinite(s.nasalPercent) ? Math.min(100, Math.max(0, s.nasalPercent)) : null;
  const rec = recording(now);
  const db = (v: number | undefined) => (v === undefined ? "—" : v === -Infinity ? "เงียบสนิท" : `${v.toFixed(1)} dB`);
  return (
    <div className="lab-meter" aria-label="ค่าล่าสุดจากแหล่งสัญญาณ">
      <div className="lab-meter__row">
        <span className="lab-meter__label">ออกจมูก (ค่าล่าสุด)</span>
        <strong className="lab-meter__value">{pct === null ? "—" : `${pct.toFixed(1)}%`}</strong>
      </div>
      <div className="lab-meter__track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label="ออกจมูก เปอร์เซ็นต์">
        <span className="lab-meter__fill" style={{ width: `${pct ?? 0}%` }} />
      </div>
      <div className="lab-meter__chips">
        {!fresh ? (
          <span className="lab-chip lab-chip--warn">
            <Icon name="unplug" size={14} /> {conn === "connected" ? "ไม่มีค่าใหม่" : conn === "connecting" ? "กำลังเชื่อมต่อ…" : "ขาดการเชื่อมต่อ"}
          </span>
        ) : s.speechDetected ? (
          <span className="lab-chip lab-chip--on">
            <Icon name="wave" size={14} /> มีเสียงพูด
          </span>
        ) : (
          <span className="lab-chip">เงียบ (ไม่นับ)</span>
        )}
        <span className="lab-chip">จมูก {fresh ? db(s.nasalDb) : "—"}</span>
        <span className="lab-chip">ปาก {fresh ? db(s.oralDb) : "—"}</span>
        {fresh && s.clip ? <span className="lab-chip lab-chip--warn">สัญญาณล้น</span> : null}
      </div>
      {rec ? (
        <p className="lab-meter__rec">
          <span className="lab-rec-dot" aria-hidden="true" /> กำลังอัด {(rec.ms / 1000).toFixed(1)} วินาที · เก็บแล้ว {rec.rows} ค่า (มีเสียงพูด {rec.speech})
        </p>
      ) : null}
    </div>
  );
}

/* ---------- setup ---------- */

function SetupCard() {
  const [code, setCode] = useState("");
  const [touched, setTouched] = useState(false);
  const [cfg, setCfg] = useState<LabConfig>(DEFAULT_CONFIG);
  const codeId = useId();
  const error = testerCodeError(code);
  const c = clampConfig(cfg);
  const takes = c.fittings * c.perType * 2;
  const setCrit = (patch: Partial<Criteria>) => setCfg((p) => ({ ...p, criteria: { ...p.criteria, ...patch } }));
  const start = () => {
    setTouched(true);
    if (error) return;
    labStore().set(createSession(code, c, new Date(), newId("lab")));
  };
  return (
    <section className="lab-card" aria-labelledby="lab-setup-title">
      <h2 id="lab-setup-title" className="lab-card__title">
        ตั้งค่าการทดสอบ
      </h2>
      <ol className="lab-howto">
        <li>ใส่เครื่องให้ผู้ใหญ่ในทีม (ผู้ทดสอบ) แล้วอ่านประโยคบนจอทีละประโยค: ประโยคไม่มีเสียงนาสิก สลับกับประโยคเสียงนาสิกเยอะ</li>
        <li>จบหนึ่งรอบ ให้ถอดเครื่องออกจนพ้นหน้า แล้วใส่กลับใหม่ ทำซ้ำจนครบทุกรอบ (ทุกรอบใช้ประโยคชุดเดิม)</li>
        <li>ดูสรุป: ค่าสองแบบแยกกันชัดไหม และใส่ใหม่แล้วได้ค่าเดิมไหม แล้วส่งออก CSV</li>
      </ol>
      <div className="lab-form">
        <label className="field" htmlFor={codeId}>
          <span className="field__label">รหัสผู้ทดสอบ</span>
          <input
            id={codeId}
            className="input"
            value={code}
            autoComplete="off"
            spellCheck={false}
            placeholder="เช่น T01"
            maxLength={12}
            aria-invalid={touched && error !== null}
            aria-describedby={`${codeId}-hint`}
            onChange={(e) => setCode(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          <span id={`${codeId}-hint`} className={touched && error ? "field__error" : "field__hint"}>
            {touched && error ? error : "ใช้รหัสเท่านั้น ห้ามใส่ชื่อ · เครื่องมือนี้สำหรับผู้ใหญ่ในทีม ห้ามใช้กับเด็ก"}
          </span>
        </label>
        <div className="lab-form__row">
          <NumberField integer label="จำนวนรอบใส่เครื่อง" hint={`${FITTINGS_MIN}–${FITTINGS_MAX} รอบ`} value={cfg.fittings} min={FITTINGS_MIN} max={FITTINGS_MAX} onCommit={(v) => setCfg((p) => ({ ...p, fittings: v }))} />
          <NumberField integer label="ประโยคแต่ละแบบต่อรอบ" hint={`1–${MAX_PER_TYPE} ประโยค`} value={cfg.perType} min={1} max={MAX_PER_TYPE} onCommit={(v) => setCfg((p) => ({ ...p, perType: v }))} />
        </div>
        <p className="lab-muted">
          รวม {c.fittings} รอบ × {c.perType * 2} ประโยค = {takes} ครั้งอัด
        </p>
        <details className="lab-details">
          <summary>เกณฑ์ผ่าน · {CRITERIA_NOTE}</summary>
          <CriteriaFields criteria={c.criteria} onChange={setCrit} />
        </details>
        <details className="lab-details">
          <summary>ประโยคที่จะใช้ ({c.perType} + {c.perType})</summary>
          <SentenceLists perType={c.perType} />
        </details>
      </div>
      <button type="button" className="btn btn--primary btn--lg btn--block" onClick={start}>
        <Icon name="play" size={20} /> เริ่มทดสอบ
      </button>
    </section>
  );
}

function SentenceLists({ perType }: { perType: number }) {
  return (
    <div className="lab-sentences">
      {(["oral", "nasal"] as const).map((t) => (
        <div key={t}>
          <TypeTag type={t} />
          <ol>
            {sentencesFor(t, perType).map((s) => (
              <li key={s.id}>{s.text}</li>
            ))}
          </ol>
        </div>
      ))}
      <p className="lab-muted">ชุดประโยคตั้งต้นที่ทีมซอฟต์แวร์เขียน ผ่านตัวตรวจเสียงนาสิกอัตโนมัติ แต่ยังไม่ได้ตรวจกับนักแก้ไขการพูด</p>
    </div>
  );
}

function CriteriaFields({ criteria, onChange }: { criteria: Criteria; onChange: (patch: Partial<Criteria>) => void }) {
  return (
    <div className="lab-form__row lab-form__row--3">
      <NumberField label="ระยะห่างขั้นต่ำทุกรอบ (จุด %)" value={criteria.minSeparation} min={0} max={100} step={0.5} onCommit={(v) => onChange({ minSeparation: v })} />
      <NumberField label="SD ข้ามรอบสูงสุด (จุด %)" value={criteria.maxSd} min={0} max={100} step={0.5} onCommit={(v) => onChange({ maxSd: v })} />
      <NumberField integer label="เฟรมเสียงพูดขั้นต่ำต่อครั้งอัด" value={criteria.minSpeechFrames} min={1} step={1} onCommit={(v) => onChange({ minSpeechFrames: v })} />
    </div>
  );
}

/* ---------- running ---------- */

function FitCard({ session }: { session: LabSession }) {
  const f = session.cursor?.fitting ?? 1;
  return (
    <section className="lab-card lab-fit" aria-labelledby="lab-fit-title">
      <p className="lab-step">
        รอบใส่เครื่อง {f}/{session.config.fittings}
      </p>
      <h2 id="lab-fit-title" className="lab-card__title">
        {f === 1 ? "ใส่เครื่องให้ผู้ทดสอบ" : "ถอดเครื่องออก แล้วใส่ใหม่"}
      </h2>
      <p>
        {f === 1
          ? "จัดแผ่นกั้นให้แนบใต้จมูก ไมค์บนอยู่ฝั่งจมูก ไมค์ล่างอยู่ฝั่งปาก ให้พร้อมก่อนเริ่มอ่าน"
          : "ถอดเครื่องออกจนพ้นหน้าจริง ๆ (ไม่ใช่แค่ขยับ) แล้วใส่กลับเหมือนตอนใช้งานจริง เพื่อดูว่าใส่ใหม่แล้วได้ค่าเดิมไหม"}
      </p>
      <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => labStore().update((s) => confirmFitted(s, f))}>
        <Icon name="check" size={20} /> ใส่เครื่องแล้ว เริ่มรอบที่ {f}
      </button>
    </section>
  );
}

interface Recording {
  collector: TakeCollector;
  stopFeed: () => void;
  startMs: number;
  startedAt: string;
  src: SignalSource;
  fitting: number;
  step: number;
}

function TakeCard({ session, onSummary }: { session: LabSession; onSummary: () => void }) {
  const cursor = session.cursor as { fitting: number; step: number };
  const plan = planSteps(session.config.perType);
  const planned = plan[cursor.step - 1];
  const sentence = sentenceById(planned.sentenceId);
  const criteria = session.config.criteria;
  const recRef = useRef<Recording | null>(null);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const take = activeTake(session, cursor.fitting, cursor.step);
  const stats = take ? takeStats(take, criteria.minSpeechFrames) : null;

  useEffect(
    () => () => {
      recRef.current?.stopFeed();
      recRef.current = null;
    },
    [],
  );

  const finish = (why: "user" | "auto") => {
    const r = recRef.current;
    if (!r) return;
    r.stopFeed();
    recRef.current = null;
    setRecording(false);
    const t: NewTake = {
      id: newId("take"),
      fitting: r.fitting,
      step: r.step,
      startedAt: r.startedAt,
      durationMs: Math.round(performance.now() - r.startMs),
      source: sourceKindOf(r.src),
      deviceId: r.collector.deviceId(),
      fw: r.collector.fw(),
      missedPackets: r.collector.missedPackets(),
      rows: r.collector.rows(),
    };
    labStore().update((s) => addTake(s, t));
    setNotice(why === "auto" ? "หยุดอัดเองเมื่อครบ 20 วินาที" : null);
  };

  const cancel = (message: string | null) => {
    const r = recRef.current;
    if (!r) return;
    r.stopFeed();
    recRef.current = null;
    setRecording(false);
    setNotice(message);
  };

  const start = () => {
    if (recRef.current) return;
    const src = signalSource();
    const startMs = performance.now();
    const collector = new TakeCollector(startMs);
    const rec: Recording = { collector, stopFeed: () => {}, startMs, startedAt: new Date().toISOString(), src, fitting: cursor.fitting, step: cursor.step };
    rec.stopFeed = pollingFeed(src, (sample, now) => {
      if (signalSource() !== src) {
        cancel("แหล่งสัญญาณเปลี่ยนระหว่างอัด ครั้งนี้ไม่ถูกบันทึก ให้อัดใหม่");
        return;
      }
      collector.offer(sample, now);
      if (collector.full() || now - startMs >= MAX_TAKE_MS) finish("auto");
    });
    recRef.current = rec;
    setNotice(null);
    setRecording(true);
  };

  // a hidden tab throttles timers to ~1 per second: samples would be lost, so the take is dropped
  useOnHidden(() => cancel("หน้าจอถูกซ่อนระหว่างอัด ครั้งนี้ไม่ถูกบันทึก ให้อัดใหม่"));

  const progress = (nowMs: number) => {
    const r = recRef.current;
    if (!r) return null;
    const rows = r.collector.rows();
    return { ms: Math.max(0, nowMs - r.startMs), rows: rows.length, speech: rows.filter((x) => x.speechDetected).length };
  };

  const go = (fitting: number, step: number) => labStore().update((s) => goTo(s, fitting, step));
  const isLast = cursor.fitting === session.config.fittings && cursor.step === plan.length;

  return (
    <section className="lab-card lab-take" aria-labelledby="lab-take-title">
      <div className="lab-take__top">
        <p className="lab-step" id="lab-take-title">
          รอบใส่เครื่อง {cursor.fitting}/{session.config.fittings} · ประโยค {cursor.step}/{plan.length}
        </p>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onSummary} disabled={recording}>
          <Icon name="chart" size={16} /> ดูสรุป
        </button>
      </div>
      <FittingDots session={session} />
      <ol className="lab-chips" aria-label={`ประโยคในรอบที่ ${cursor.fitting}`}>
        {plan.map((p) => {
          const t = activeTake(session, cursor.fitting, p.step);
          const st = t ? takeStats(t, criteria.minSpeechFrames) : null;
          const state = p.step === cursor.step ? "current" : !st ? "empty" : st.enough ? "done" : "low";
          return (
            <li key={p.step}>
              <button
                type="button"
                className={`lab-chipbtn lab-chipbtn--${p.type} is-${state}`}
                aria-current={p.step === cursor.step ? "step" : undefined}
                disabled={recording}
                onClick={() => go(cursor.fitting, p.step)}
                title={sentenceById(p.sentenceId)?.text}
              >
                {state === "done" ? <Icon name="check" size={14} /> : state === "low" ? <Icon name="alert" size={14} /> : null}
                {p.type === "oral" ? "ปาก" : "นาสิก"} {Math.ceil(p.step / 2)}
              </button>
            </li>
          );
        })}
      </ol>

      <TypeTag type={planned.type} />
      <p className="lab-sentence" lang="th">
        {sentence?.text}
      </p>
      <p className="lab-muted">
        {recording ? "อ่านประโยคนี้ด้วยเสียงพูดปกติหนึ่งครั้ง แล้วกด “หยุดอัด”" : "กด “เริ่มอัด” แล้วอ่านประโยคนี้ด้วยเสียงพูดปกติหนึ่งครั้ง"}
      </p>

      <div className="lab-actions">
        {recording ? (
          <>
            <button type="button" className="btn btn--primary btn--lg lab-actions__main" onClick={() => finish("user")}>
              <Icon name="pause" size={20} /> หยุดอัด
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => cancel("ยกเลิกแล้ว ครั้งนี้ไม่ถูกบันทึก")}>
              ยกเลิก
            </button>
          </>
        ) : stats ? (
          <>
            <button type="button" className="btn btn--primary btn--lg lab-actions__main" onClick={() => labStore().update(advance)}>
              {isLast ? "ไปที่สรุป" : "ประโยคถัดไป"} <Icon name="next" size={20} />
            </button>
            <button type="button" className="btn btn--secondary" onClick={start}>
              <Icon name="refresh" size={18} /> อัดประโยคนี้ใหม่
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary btn--lg lab-actions__main" onClick={start}>
            <Icon name="mic" size={20} /> เริ่มอัด
          </button>
        )}
      </div>

      <LiveMeter recording={progress} />

      <div aria-live="polite" className="lab-live">
        {notice ? <p className="lab-note">{notice}</p> : null}
        {!recording && take && stats ? (
          <div className={`lab-result${stats.enough ? "" : " lab-result--low"}`}>
            <p>
              <strong>อัดแล้ว (ครั้งที่ {take.attempt})</strong> · ค่าเฉลี่ยออกจมูก <strong>{fmt1(stats.mean)}%</strong> จากเฟรมเสียงพูด {stats.speechFrames} จาก {stats.totalFrames} ค่า
              {take.source === "demo" ? " · ข้อมูลเดโม" : ""}
            </p>
            {!stats.enough ? <p>เสียงพูดน้อยกว่าเกณฑ์ {criteria.minSpeechFrames} เฟรม ครั้งนี้จะไม่นับ ให้อัดใหม่</p> : null}
            {stats.clipFrames > 0 ? <p>มีสัญญาณล้น {stats.clipFrames} ค่า ลองพูดเบาลงหรือลดความไวไมค์</p> : null}
            {stats.deadFrames > 0 ? <p>มี {stats.deadFrames} ค่าที่ไมค์ช่องหนึ่งเงียบสนิท ตรวจสายไมค์ก่อนอัดใหม่</p> : null}
            {take.missedPackets ? <p>แพ็กเก็ตหาย {take.missedPackets} ชิ้น (นับจาก seq)</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function FittingDots({ session }: { session: LabSession }) {
  const sum = summarize(session);
  const current = session.cursor?.fitting ?? 0;
  return (
    <ol className="lab-fdots" aria-label="รอบใส่เครื่อง">
      {sum.fittings.map((f) => (
        <li key={f.fitting} className={`lab-fdot${f.fitting === current ? " is-current" : ""}${f.complete ? " is-done" : ""}`}>
          <span className="sr-only">รอบ {f.fitting}{f.complete ? " ครบแล้ว" : ` อัดแล้ว ${f.recorded} จาก ${f.expected}`}</span>
          <span aria-hidden="true">{f.fitting}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- summary ---------- */

function StripChart({ summary }: { summary: LabSummary }) {
  const pos = (v: number | null) => (v === null ? null : `${Math.min(100, Math.max(0, v))}%`);
  return (
    <figure className="lab-strip" aria-label="ค่าเฉลี่ยแต่ละรอบบนแกน 0–100%">
      <div className="lab-strip__legend" aria-hidden="true">
        <span className="lab-strip__key lab-strip__key--oral">ไม่มีเสียงนาสิก</span>
        <span className="lab-strip__key lab-strip__key--nasal">เสียงนาสิกเยอะ</span>
      </div>
      {summary.fittings.map((f) => {
        const o = pos(f.oralMean);
        const n = pos(f.nasalMean);
        return (
          <div key={f.fitting} className="lab-strip__row">
            <span className="lab-strip__label">รอบ {f.fitting}</span>
            <span className="lab-strip__axis">
              {o && n ? <span className="lab-strip__gap" style={{ left: `min(${o}, ${n})`, width: `${Math.abs((f.nasalMean as number) - (f.oralMean as number))}%` }} /> : null}
              {o ? <span className="lab-strip__dot lab-strip__dot--oral" style={{ left: o }} /> : null}
              {n ? <span className="lab-strip__dot lab-strip__dot--nasal" style={{ left: n }} /> : null}
            </span>
          </div>
        );
      })}
      <div className="lab-strip__row lab-strip__row--scale" aria-hidden="true">
        <span />
        <span className="lab-strip__scale">
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </span>
      </div>
    </figure>
  );
}

function SummaryView({ session, onBack }: { session: LabSession; onBack: () => void }) {
  const sum = summarize(session);
  const v = verdict(sum);
  const reasons = reasonLines(sum.reasons, sum.criteria);
  const [confirmClear, setConfirmClear] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmClear) cancelRef.current?.focus();
  }, [confirmClear]);
  const c = sum.criteria;
  const setCrit = (patch: Partial<Criteria>) => labStore().update((s) => ({ ...s, config: { ...s.config, criteria: clampCriteria({ ...s.config.criteria, ...patch }) } }));
  const anyDemo = session.takes.some((t) => t.source === "demo");
  const spreadOk = (sd: number | null) => (sd === null ? null : sd <= c.maxSd);

  return (
    <section className="lab-card lab-sum" aria-labelledby="lab-sum-title">
      <div className="lab-take__top">
        <h2 id="lab-sum-title" className="lab-card__title">
          สรุปผล · ผู้ทดสอบ {session.testerCode}
        </h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onBack}>
          <Icon name="back" size={16} /> กลับไปอัดต่อ
        </button>
      </div>

      <div className={`lab-verdict lab-verdict--${v.tone}`} role="status">
        <Icon name={v.tone === "hold" ? "info" : "check"} size={24} />
        <div>
          <p className="lab-verdict__title">{v.title}</p>
          <p>{v.note}</p>
          {reasons.length ? (
            <ul className="lab-verdict__reasons">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {sum.source === "demo" || sum.source === "mixed" ? (
        <p className="lab-demo-flag">
          <span className="badge badge--demo">เดโม</span> {sum.source === "mixed" ? "ชุดนี้มีทั้งค่าจากอุปกรณ์และค่าจำลองปนกัน จึงนับเป็นข้อมูลเดโม" : "ทุกค่าในชุดนี้มาจากสัญญาณจำลอง ไม่ใช่ค่าจริง"}
        </p>
      ) : null}

      <h3 className="lab-h3">ค่าสองแบบแยกกันชัดไหม (แต่ละรอบใส่เครื่อง)</h3>
      <StripChart summary={sum} />
      <div className="lab-table-wrap">
        <table className="lab-table">
          <thead>
            <tr>
              <th scope="col">รอบ</th>
              <th scope="col" className="is-oral">
                ไม่มีเสียงนาสิก
              </th>
              <th scope="col" className="is-nasal">
                เสียงนาสิกเยอะ
              </th>
              <th scope="col">ห่างกัน</th>
              <th scope="col">ผล</th>
            </tr>
          </thead>
          <tbody>
            {sum.fittings.map((f) => (
              <tr key={f.fitting}>
                <th scope="row">{f.fitting}</th>
                <td>{fmt1(f.oralMean)}</td>
                <td>{fmt1(f.nasalMean)}</td>
                <td>{fmt1(f.separation)}</td>
                <td>
                  {!f.complete ? (
                    <span className="badge">
                      ยังไม่ครบ {f.recorded - f.lowSpeech}/{f.expected}
                    </span>
                  ) : f.separationOk ? (
                    <span className="badge badge--ok">ห่างพอ</span>
                  ) : (
                    <span className="badge badge--warn">ห่างไม่พอ</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="lab-muted">ค่าเฉลี่ยออกจมูก (%) จากเฟรมที่มีเสียงพูดเท่านั้น · ห่างกัน = เสียงนาสิกเยอะ − ไม่มีเสียงนาสิก · เกณฑ์ ≥ {fmtNum(c.minSeparation)} จุดทุกรอบ</p>

      <h3 className="lab-h3">ใส่ใหม่แล้วได้ค่าเดิมไหม (ข้ามรอบ)</h3>
      <div className="lab-table-wrap">
        <table className="lab-table">
          <thead>
            <tr>
              <th scope="col">ประโยค</th>
              <th scope="col">SD</th>
              <th scope="col">ช่วง</th>
              <th scope="col">ผล</th>
            </tr>
          </thead>
          <tbody>
            {(["oral", "nasal"] as const).map((t) => {
              const sp = sum[t];
              const ok = spreadOk(sp.sd);
              return (
                <tr key={t}>
                  <th scope="row" className={`is-${t}`}>
                    {t === "oral" ? "ไม่มีเสียงนาสิก" : "เสียงนาสิกเยอะ"}
                  </th>
                  <td>{fmt1(sp.sd)}</td>
                  <td>{sp.range === null ? "—" : `${fmt1(sp.range)} (${fmt1(sp.min)}–${fmt1(sp.max)})`}</td>
                  <td>{ok === null ? <span className="badge">ต้องครบ 2 รอบขึ้นไป</span> : ok ? <span className="badge badge--ok">ใกล้เดิม</span> : <span className="badge badge--warn">เปลี่ยนมาก</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="lab-muted">SD แบบตัวอย่าง (n−1) ของค่าเฉลี่ยแต่ละรอบ คิดจากรอบที่อัดครบเท่านั้น ({sum.oral.n} รอบ) · เกณฑ์ SD ≤ {fmtNum(c.maxSd)} จุด</p>

      <details className="lab-details">
        <summary>ทุกครั้งอัด ({sum.takes.length})</summary>
        <div className="lab-table-wrap">
          <table className="lab-table lab-table--takes">
            <thead>
              <tr>
                <th scope="col">รอบ</th>
                <th scope="col">ประโยค</th>
                <th scope="col">ครั้งที่</th>
                <th scope="col">เฉลี่ย %</th>
                <th scope="col">เสียงพูด/ทั้งหมด</th>
                <th scope="col">ใช้ในสรุป</th>
              </tr>
            </thead>
            <tbody>
              {sum.takes.map((t) => (
                <tr key={t.takeId} className={t.superseded ? "is-superseded" : undefined}>
                  <td>{t.fitting}</td>
                  <td className={`is-${t.sentenceType}`}>{sentenceById(t.sentenceId)?.text}</td>
                  <td>{t.attempt}</td>
                  <td>{fmt1(t.mean)}</td>
                  <td>
                    {t.speechFrames}/{t.totalFrames}
                  </td>
                  <td>{t.superseded ? "ไม่ (อัดใหม่แล้ว)" : t.enough ? "ใช้" : "ไม่ (เสียงพูดน้อย)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <details className="lab-details">
        <summary>ปรับเกณฑ์ · {CRITERIA_NOTE}</summary>
        <CriteriaFields criteria={c} onChange={setCrit} />
      </details>

      <div className="lab-export">
        <h3 className="lab-h3">ส่งออก CSV</h3>
        <p className="lab-muted">
          UTF-8 (เปิดใน Excel เป็นภาษาไทยได้) · ชื่อไฟล์มีวันที่และรหัสผู้ทดสอบ{anyDemo ? " · ข้อมูลเดโมมีคำว่า demo ทุกแถวและในชื่อไฟล์" : ""}
        </p>
        <div className="lab-actions">
          <button type="button" className="btn btn--primary" disabled={session.takes.length === 0} onClick={() => download(csvFileName(session, "raw", new Date()), rawCsv(session))}>
            <Icon name="save" size={18} /> ค่าดิบทุกค่า (CSV)
          </button>
          <button type="button" className="btn btn--secondary" disabled={session.takes.length === 0} onClick={() => download(csvFileName(session, "summary", new Date()), summaryCsv(session, sum))}>
            <Icon name="save" size={18} /> สรุป (CSV)
          </button>
        </div>
        <details className="lab-details">
          <summary>คำอธิบายคอลัมน์</summary>
          <ColumnDocs title="ไฟล์ค่าดิบ" cols={RAW_COLUMNS} />
          <ColumnDocs title="ไฟล์สรุป" cols={SUMMARY_COLUMNS} />
        </details>
      </div>

      <div className="lab-clear">
        {confirmClear ? (
          <div className="lab-confirm" role="alertdialog" aria-labelledby="lab-confirm-text">
            <p id="lab-confirm-text">ล้างข้อมูลทดสอบชุดนี้ทั้งหมดออกจากเครื่องนี้? ย้อนกลับไม่ได้ ถ้ายังต้องใช้ ให้ส่งออก CSV ก่อน (ข้อมูลเด็กไม่ถูกแตะ)</p>
            <div className="lab-actions">
              <button type="button" className="btn btn--danger-ghost" onClick={() => labStore().clear()}>
                <Icon name="trash" size={18} /> ล้างเลย
              </button>
              <button type="button" className="btn btn--secondary" ref={cancelRef} onClick={() => setConfirmClear(false)}>
                ยกเลิก
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmClear(true)}>
            <Icon name="trash" size={16} /> ล้างข้อมูลทดสอบและเริ่มชุดใหม่
          </button>
        )}
      </div>
    </section>
  );
}

function ColumnDocs({ title, cols }: { title: string; cols: readonly { key: string; th: string }[] }) {
  return (
    <div className="lab-cols">
      <h4>{title}</h4>
      <dl>
        {cols.map((c) => (
          <div key={c.key}>
            <dt>
              <code>{c.key}</code>
            </dt>
            <dd>{c.th}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ---------- side: where the numbers come from ---------- */

function SourcePanel({ type }: { type: SentenceType | null }) {
  const src = useSignalSource();
  const conn = useConnection();
  const demo = src.kind === "mock";
  const preset = (oralPercent: number) => mockSource.setParams({ pattern: "manual", oralPercent, speechMode: "on" });
  return (
    <section className="lab-card lab-source" aria-labelledby="lab-source-title">
      <h2 id="lab-source-title" className="lab-card__title lab-card__title--sm">
        แหล่งสัญญาณ <SourceBadge kind={demo ? "demo" : "device"} />
      </h2>
      {demo ? (
        <>
          <p>ตอนนี้ใช้สัญญาณจำลอง ทุกค่าที่อัดจะติดป้าย demo ทั้งบนจอและใน CSV ใช้ลองขั้นตอนเท่านั้น</p>
          <ol className="lab-howto lab-howto--small">
            <li>กด “เริ่มอัด” แล้วในแผงจำลองด้านล่างกด “มีเสียง” (หรือกดค้าง “กดค้างเพื่อพูด” / ปุ่ม Space)</li>
            <li>ประโยคไม่มีเสียงนาสิก: เลื่อนแถบไปทาง “ออกปากมาก” (เช่น ออกปาก 80%) · ประโยคเสียงนาสิกเยอะ: เลื่อนไปทาง “ออกจมูกมาก” (เช่น ออกปาก 40%)</li>
            <li>อยากเห็นผล “ยังไม่ผ่าน”: ตั้งสองแบบให้ใกล้กัน หรือเปลี่ยนค่ามาก ๆ ระหว่างรอบใส่เครื่อง</li>
          </ol>
          <div className="lab-presets" role="group" aria-label="ตั้งค่าเดโมเร็ว">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => preset(80)}>
              <Icon name="mouth" size={16} /> จำลองเสียงปาก (ออกปาก 80%)
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => preset(40)}>
              <Icon name="nose" size={16} /> จำลองเสียงนาสิก (ออกปาก 40%)
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => mockSource.setParams({ speechMode: "off" })}>
              ปิดเสียงพูด
            </button>
          </div>
        </>
      ) : (
        <p>
          ตอนนี้รับค่าจากอุปกรณ์ ({conn === "connected" ? "เชื่อมต่อแล้ว" : conn === "connecting" ? "กำลังเชื่อมต่อ…" : "ขาดการเชื่อมต่อ"}) · ถ้าสลับแหล่งสัญญาณระหว่างอัด ครั้งนั้นจะไม่ถูกบันทึก
        </p>
      )}
      <DemoPanel target={{ kind: type === "nasal" ? "nasal" : "oral", threshold: 60 }} />
      <details className="lab-details">
        <summary>เชื่อมต่ออุปกรณ์จริง (ESP32)</summary>
        <SourceSwitch />
      </details>
    </section>
  );
}

/* ---------- screen ---------- */

export function LabScreen() {
  const { session, saved } = useLab();
  const src = useSignalSource();
  // "show the summary" belongs to one session: clearing and starting again opens the recording view
  const [summaryFor, setSummaryFor] = useState<string | null>(null);
  const showSummary = session !== null && summaryFor === session.id;
  const cursor = session?.cursor ?? null;
  const summaryOpen = session !== null && (showSummary || cursor === null);
  const currentType = session && cursor ? planSteps(session.config.perType)[cursor.step - 1]?.type ?? null : null;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [summaryOpen]);

  const backToRecording = () => {
    setSummaryFor(null);
    if (!session || session.cursor) return;
    // every step visited: reopen the first step that still needs a usable take
    const sum = summarize(session);
    for (const f of sum.fittings) {
      for (const p of planSteps(session.config.perType)) {
        const t = activeTake(session, f.fitting, p.step);
        if (!t || !takeStats(t, session.config.criteria.minSpeechFrames).enough) {
          labStore().update((s) => goTo(s, f.fitting, p.step));
          return;
        }
      }
    }
    labStore().update((s) => goTo(s, s.config.fittings, planSteps(s.config.perType).length));
  };

  return (
    <div className="lab">
      <header className="lab-head">
        <div className="lab-head__text">
          <p className="lab-head__eyebrow">
            ห้องแล็บ · ต้นแบบ <SourceBadge kind={sourceKindOf(src)} />
          </p>
          <h1 className="lab-head__title">ทดสอบความแม่นของเครื่องกับผู้ใหญ่ในทีม</h1>
          <p className="lab-head__sub">ทำก่อนให้เด็กคนไหนเล่น · ใช้รหัสผู้ทดสอบ ไม่ใส่ชื่อ · ไม่อัดเสียง เก็บแค่ตัวเลขจากอุปกรณ์</p>
        </div>
        <a className="btn btn--ghost btn--sm" href={hrefFor("home")}>
          <Icon name="back" size={16} /> หน้าหลัก
        </a>
      </header>
      <p className="lab-disclaimer" role="note">
        <Icon name="info" size={18} /> {LAB_DISCLAIMER}
      </p>
      {session && !saved ? <p className="lab-note lab-note--warn">บันทึกลงเครื่องนี้ไม่ได้ (พื้นที่เต็มหรือถูกปิด) ข้อมูลยังอยู่จนกว่าจะปิดหน้า ให้ส่งออก CSV ก่อนปิด</p> : null}

      <div className="lab-layout">
        <main className="lab-main">
          {!session ? (
            <SetupCard />
          ) : summaryOpen ? (
            <SummaryView session={session} onBack={backToRecording} />
          ) : cursor && cursor.fitting > session.fitted ? (
            <FitCard session={session} />
          ) : (
            <TakeCard key={`${cursor?.fitting}-${cursor?.step}`} session={session} onSummary={() => setSummaryFor(session.id)} />
          )}
        </main>
        <aside className="lab-side">
          <SourcePanel type={currentType} />
        </aside>
      </div>

      <footer className="lab-foot">
        <p>
          <strong>{LAB_DISCLAIMER}</strong>
        </p>
        <p>
          เครื่องมือนี้สำหรับผู้ใหญ่ในทีมเท่านั้น · ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้ที่คีย์ <code>{LAB_STORAGE_KEY}</code> แยกจากข้อมูลเด็ก · ยังไม่เคยเทียบกับ Nasometer
        </p>
      </footer>
    </div>
  );
}
