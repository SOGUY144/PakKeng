import { useEffect, useId, useRef, useState } from "react";
import { SourceSwitch } from "../components/CallParts";
import { DemoPanel } from "../components/DemoPanel";
import { Icon } from "../components/Icon";
import { RESEARCH_NOTE } from "../data/copy";
import { useGameLoop, useOnHidden } from "../lib/hooks";
import { hrefFor } from "../lib/router";
import { CHANGE_TEXT, CRITERIA_NOTE, fmtNum, labStatus, PROBLEM_TEXT, reasonLines, rowResultText, TYPE_LABEL } from "../lab/copy";
import { csvFileName, RAW_COLUMNS, rawCsv, SUMMARY_COLUMNS, summaryCsv, TAKE_COLUMNS, takesCsv, takesFileName } from "../lab/csv";
import { labStore, useLab } from "../lab/labStore";
import {
  activeTake,
  addTake,
  baffleError,
  clampCriteria,
  confirmFitted,
  createSession,
  DEFAULT_CONFIG,
  DEFAULT_SENTENCES,
  goTo,
  needsFitting,
  NO_CRITERIA,
  planSteps,
  redoFitting,
  targetChange,
  testerCodeError,
  type NewTake,
} from "../lab/protocol";
import { pollingFeed, TakeCollector } from "../lab/recorder";
import { LAB_SENTENCES, sentenceById, type SentenceType } from "../lab/sentences";
import { LAB_STORAGE_KEY } from "../lab/storage";
import { nextOpen, statsFor, summarize, type LabSummary, type RowResult } from "../lab/summary";
import type { Criteria, LabSession, LabTarget, SourceKind } from "../lab/types";
import { mockSource, signalSource, useConnection, useSignalSource } from "../signal/mock";
import { CHANNEL_TEXT, frameQuality, QUALITY_DEFAULTS } from "../signal/quality";
import type { SignalSource } from "../signal/types";
import "../styles/lab.css";

/**
 * หน้าทดสอบเครื่อง (#/lab, ภาพ F) — สำหรับผู้ใหญ่ในทีม ก่อนให้เด็กใช้เครื่อง
 * ไม่มีเมนูไหนลิงก์มาที่นี่ เปิดได้จากที่อยู่ #/lab เท่านั้น · ไม่อัดเสียง เก็บแค่ตัวเลขจากอุปกรณ์ + รหัสผู้ทดสอบ
 * ป้าย "ยังไม่ผ่าน · ห้ามใช้กับเด็ก" อยู่ทุกสถานะ: ยังไม่มีขั้นตอนให้หมอยืนยันในแอป
 */

/** A take stops by itself after this long. */
const MAX_TAKE_MS = 20_000;
/** A sample older than this is "no new data". */
const STALE_MS = 600;
/** The live box is for reading, not for animation. */
const LIVE_MS = 100;

const fmt1 = (v: number | null) => (v === null ? "—" : v.toFixed(1));
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });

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


function targetOf(src: SignalSource): LabTarget {
  const id = src.identity?.();
  return { source: sourceKindOf(src), deviceId: id?.deviceId ?? null, fw: id?.fw ?? null };
}

/* ---------- small parts ---------- */

/** A criterion: empty stays empty (nobody has set it), a number is pulled into range on blur. */
function LimitField(props: { label: string; value: number | null; min: number; max?: number; step?: number; onCommit: (v: number | null) => void }) {
  const id = useId();
  const show = (v: number | null) => (v === null ? "" : String(v));
  const [text, setText] = useState(show(props.value));
  const commit = () => {
    const n = Number(text);
    const v = text.trim() === "" || !Number.isFinite(n) ? null : Math.min(props.max ?? Infinity, Math.max(props.min, n));
    setText(show(v));
    if (v !== props.value) props.onCommit(v);
  };
  return (
    <label className="field lab-num" htmlFor={id}>
      <span className="field__label">{props.label}</span>
      <input id={id} className="input" type="number" inputMode="decimal" placeholder="ยังไม่ตั้ง" min={props.min} max={props.max} step={props.step ?? 0.5} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
    </label>
  );
}

function CriteriaFields({ criteria: c, old, onChange }: { criteria: Criteria; old: boolean; onChange: (patch: Partial<Criteria>) => void }) {
  return (
    <div className="lab-form__row">
      <LimitField label="สองชนิดประโยคห่างกันอย่างน้อย (จุด)" value={c.minSeparation} min={0} max={100} onCommit={(v) => onChange({ minSeparation: v })} />
      {old ? (
        <LimitField label="SD ข้ามครั้งไม่เกิน (จุด)" value={c.maxSd} min={0} max={100} onCommit={(v) => onChange({ maxSd: v })} />
      ) : (
        <LimitField label="ใส่ซ้ำแล้วต่างกันไม่เกิน (จุด)" value={c.maxRange} min={0} max={100} onCommit={(v) => onChange({ maxRange: v })} />
      )}
      <LimitField label="ค่าที่มีเสียงพูดอย่างน้อยต่อรอบ (ค่า)" value={c.minSpeechFrames} min={1} step={1} onCommit={(v) => onChange({ minSpeechFrames: v })} />
    </div>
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

/* ---------- header ---------- */

function StatusHeader({ session, summary }: { session: LabSession | null; summary: LabSummary | null }) {
  const src = useSignalSource();
  const status = labStatus(session, summary, src.connection() === "connected" ? targetOf(src) : null);
  // a device says who it is in its packets, which tell nobody when they arrive: look once a second
  const [, look] = useState(0);
  const live = src.kind !== "mock";
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => look((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [live]);
  // runs saved by the first version have no lock: their takes still say where they came from
  const t: LabTarget = session?.target ?? session?.takes.at(-1) ?? targetOf(src);
  const demo = t.source === "demo";
  return (
    <header className="lab-bar">
      <a className="lab-back" href={hrefFor("home")} aria-label="กลับหน้าหลัก">
        <Icon name="back" size={22} />
      </a>
      <h1 className="lab-bar__title">
        ทดสอบความแม่นของเครื่อง
        <small>สำหรับทีมและผู้ใหญ่เท่านั้น</small>
      </h1>
      <div className="lab-status" role="status">
        <span className="lab-status__icon">
          <Icon name="lock" size={20} />
        </span>
        <span>
          <b>{status.title}</b>
          <small>{status.detail}</small>
        </span>
      </div>
      <ul className="lab-meta" aria-label="ชุดทดสอบนี้">
        <li className={demo ? "is-demo" : undefined}>{demo ? "โหมดสาธิต ไม่ใช่เครื่องจริง" : `เครื่อง ${t.deviceId ?? "ไม่ทราบรหัส"}`}</li>
        {demo ? null : <li>เฟิร์มแวร์ {t.fw ?? "ไม่ทราบ"}</li>}
        {session ? (
          <>
            <li>แผ่นกั้นรุ่น {session.baffle ?? "ไม่ได้ระบุ"}</li>
            <li>ผู้ทดสอบ {session.testerCode}</li>
            <li>{fmtDay(session.createdAt)}</li>
          </>
        ) : null}
      </ul>
    </header>
  );
}

/* ---------- setup ---------- */

function SetupBox() {
  const [code, setCode] = useState("");
  const [baffle, setBaffle] = useState("");
  const [touched, setTouched] = useState(false);
  const [sentences, setSentences] = useState(DEFAULT_SENTENCES);
  const [criteria, setCriteria] = useState<Criteria>(NO_CRITERIA);
  const id = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const baffleRef = useRef<HTMLInputElement>(null);
  const codeBad = touched ? testerCodeError(code) : null;
  const baffleBad = baffleError(baffle);
  const start = () => {
    setTouched(true);
    if (testerCodeError(code)) return codeRef.current?.focus();
    if (baffleBad) return baffleRef.current?.focus();
    labStore().set(createSession(code, { ...DEFAULT_CONFIG, sentences, criteria }, new Date(), newId("lab"), baffle));
  };
  return (
    <section className="lab-box" aria-labelledby="lab-setup">
      <h2 id="lab-setup">เริ่มชุดทดสอบ</h2>
      <p className="lab-hint">ผู้ใหญ่อาสาใส่เครื่อง 5 ครั้ง ถอดแล้วใส่ใหม่ทุกครั้ง แต่ละครั้งอ่าน 2 ประโยค ประโยคละ 3 รอบ รวม 30 รอบ</p>
      <div className="lab-form__row">
        <label className="field" htmlFor={`${id}-code`}>
          <span className="field__label">รหัสผู้ทดสอบ</span>
          <input id={`${id}-code`} ref={codeRef} className="input" value={code} autoComplete="off" spellCheck={false} placeholder="เช่น T01" maxLength={12} aria-invalid={codeBad !== null} aria-describedby={`${id}-code-hint`} onChange={(e) => setCode(e.target.value)} />
          <span id={`${id}-code-hint`} className={codeBad ? "field__error" : "field__hint"}>
            {codeBad ?? "ใช้รหัสเท่านั้น ห้ามใส่ชื่อ"}
          </span>
        </label>
        <label className="field" htmlFor={`${id}-baffle`}>
          <span className="field__label">รุ่นแผ่นกั้น</span>
          <input id={`${id}-baffle`} ref={baffleRef} className="input" value={baffle} autoComplete="off" spellCheck={false} placeholder="เช่น B" maxLength={12} aria-invalid={baffleBad !== null} aria-describedby={`${id}-baffle-hint`} onChange={(e) => setBaffle(e.target.value)} />
          <span id={`${id}-baffle-hint`} className={baffleBad ? "field__error" : "field__hint"}>
            {baffleBad ?? "ไม่ระบุก็เริ่มได้ แต่ใช้เป็นผลของเครื่องไม่ได้"}
          </span>
        </label>
      </div>
      <div className="lab-form__row">
        {(["oral", "nasal"] as const).map((type) => (
          <label key={type} className="field" htmlFor={`${id}-${type}`}>
            <span className="field__label">{TYPE_LABEL[type]}</span>
            <select id={`${id}-${type}`} className="input" value={sentences[type]} onChange={(e) => setSentences((p) => ({ ...p, [type]: e.target.value }))}>
              {LAB_SENTENCES.filter((x) => x.type === type).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.text}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="lab-hint">เป็นประโยคตัวอย่างที่ทีมซอฟต์แวร์เขียน ประโยคจริงให้หมอเลือก</p>
      <details className="lab-details">
        <summary>เกณฑ์ · {CRITERIA_NOTE}</summary>
        <CriteriaFields criteria={criteria} old={false} onChange={(p) => setCriteria((c) => clampCriteria({ ...c, ...p }))} />
      </details>
      <button type="button" className="btn btn--primary btn--lg btn--block" onClick={start}>
        <Icon name="play" size={20} /> เริ่มชุดทดสอบ
      </button>
    </section>
  );
}

/* ---------- left: fittings, sentence, live values ---------- */

function FitTiles({ session, summary }: { session: LabSession; summary: LabSummary }) {
  const total = session.config.fittings;
  const now = session.cursor?.fitting ?? null;
  const flagged = summary.fittings.filter((f) => f.flagged && f.fitting !== now).map((f) => f.fitting);
  return (
    <section className="lab-box" aria-labelledby="lab-fits">
      <h2 id="lab-fits" tabIndex={-1} data-stage-focus={now === null ? "" : undefined}>
        {now === null ? (summary.complete ? `ใส่ครบ ${total} ครั้ง` : "ยังมีรอบที่ขาด") : `ใส่เครื่องครั้งที่ ${now} จาก ${total}`} <small>{now === null ? (flagged.length ? `ครั้งที่ ${flagged.join(", ")} ควรทำใหม่` : "") : "ถอดแล้วใส่ใหม่ทุกครั้ง"}</small>
      </h2>
      <ol className="lab-fits">
        {summary.fittings.map((f) => {
          const state = f.fitting === now ? "now" : f.flagged ? "flag" : f.complete ? "done" : "wait";
          return (
            <li key={f.fitting} className={`lab-fit is-${state}`} aria-current={state === "now" ? "step" : undefined}>
              <b aria-hidden="true">{state === "done" ? <Icon name="check" size={16} /> : state === "flag" ? "!" : f.fitting}</b>
              <span>
                <span className="lab-fit__word">ครั้งที่ </span>
                {f.fitting}
              </span>
              <span className="sr-only">{state === "now" ? "กำลังทำ" : state === "flag" ? "ควรทำใหม่" : state === "done" ? "ครบแล้ว" : `อัดแล้ว ${f.recorded} จาก ${f.expected}`}</span>
            </li>
          );
        })}
      </ol>
      {now === null ? <AfterRun session={session} summary={summary} /> : null}
    </section>
  );
}

function AfterRun({ session, summary }: { session: LabSession; summary: LabSummary }) {
  const redo = (f: number) => labStore().update((s) => redoFitting(s, f));
  const flagged = summary.fittings.filter((f) => f.flagged);
  const others = summary.fittings.filter((f) => !f.flagged && f.recorded > 0);
  if (!summary.complete) {
    return (
      <button type="button" className="btn btn--primary" onClick={() => labStore().update(nextOpen)}>
        <Icon name="next" size={18} /> ไปรอบที่ยังขาด
      </button>
    );
  }
  return (
    <>
      {flagged.length ? <p className="lab-hint">อาจใส่เครื่องหลวม หรือแผ่นกั้นเลื่อน · ทำใหม่แล้วข้อมูลเดิมยังอยู่ใน CSV ทั้งสองชุด ตารางใช้ชุดใหม่</p> : null}
      {flagged.length ? (
        <div className="lab-actions">
          {flagged.map((f, i) => (
            <button key={f.fitting} type="button" className={`btn ${i === 0 ? "btn--primary" : "btn--secondary"}`} onClick={() => redo(f.fitting)}>
              <Icon name="refresh" size={18} /> ทำครั้งที่ {f.fitting} ใหม่
            </button>
          ))}
        </div>
      ) : null}
      {others.length ? (
        <details className="lab-details">
          <summary>ทำครั้งอื่นใหม่</summary>
          <div className="lab-actions">
            {others.map((f) => (
              <button key={f.fitting} type="button" className="btn btn--secondary btn--sm" onClick={() => redo(f.fitting)}>
                ครั้งที่ {f.fitting}
              </button>
            ))}
          </div>
        </details>
      ) : null}
      <p className="lab-hint">
        {session.target?.source === "device"
          ? `ผลนี้ผูกกับเครื่อง ${session.target.deviceId ?? "ไม่ทราบรหัส"} เฟิร์มแวร์ ${session.target.fw ?? "ไม่ทราบ"} แผ่นกั้นรุ่น ${session.baffle ?? "ไม่ได้ระบุ"}`
          : "ชุดนี้ไม่ผูกกับเครื่องไหน"}{" "}
        · เปลี่ยนเครื่อง เฟิร์มแวร์ หรือแผ่นกั้นเมื่อไร ต้องทดสอบใหม่ทั้งชุด
      </p>
    </>
  );
}

function WhoUnlocks() {
  return (
    <section className="lab-box" aria-labelledby="lab-unlock">
      <h2 id="lab-unlock">ใครปลดล็อกให้ใช้กับเด็กได้</h2>
      <p className="lab-hint">หมอหรือนักแก้ไขการพูดเท่านั้น แม้ผลเข้าเกณฑ์ ป้าย “ยังไม่ผ่าน · ห้ามใช้กับเด็ก” ก็ยังอยู่ ตอนนี้แอปยังไม่มีขั้นตอนให้หมอยืนยัน และเกมยังไม่ล็อกเอง ทีมต้องไม่ให้เด็กใช้เครื่องนี้</p>
    </section>
  );
}

function PutOnBox({ fitting, again }: { fitting: number; again: boolean }) {
  return (
    <section className="lab-box" aria-labelledby="lab-puton">
      <h2 id="lab-puton">{fitting === 1 && !again ? "ใส่เครื่องให้ผู้ทดสอบ" : "ถอดเครื่องออก แล้วใส่ใหม่"}</h2>
      <p className="lab-hint">{fitting === 1 && !again ? "แผ่นกั้นแนบใต้จมูก ไมค์บนอยู่ฝั่งจมูก ไมค์ล่างอยู่ฝั่งปาก" : "ถอดออกจนพ้นหน้า ไม่ใช่แค่ขยับ แล้วใส่กลับเหมือนตอนใช้งานจริง"}</p>
      <button type="button" className="btn btn--primary btn--lg btn--block" data-stage-focus="" onClick={() => labStore().update((s) => confirmFitted(s, fitting))}>
        <Icon name="check" size={20} /> ใส่แล้ว เริ่มครั้งที่ {fitting}
      </button>
    </section>
  );
}

type Tone = "ok" | "warn" | "off";

function Quality({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={`lab-q is-${tone}`}>
      {tone === "off" ? null : <Icon name={tone === "ok" ? "check" : "alert"} size={14} />}
      {children}
    </span>
  );
}

/** What the active source says right now, and how long this take has run. */
function LiveValues({ session, startedAt }: { session: LabSession; startedAt: number | null }) {
  const [now, setNow] = useState(0);
  useGameLoop((t) => setNow((p) => (t - p >= LIVE_MS ? t : p)), true);
  const src = signalSource();
  const conn = src.connection();
  const s = src.latest();
  const fresh = s !== null && conn === "connected" && now - s.t < STALE_MS;
  const q = fresh ? frameQuality(s) : null;
  const pct = fresh && Number.isFinite(s.nasalPercent) ? Math.min(100, Math.max(0, s.nasalPercent)) : null;
  const air = fresh && s.airflow !== undefined && Number.isFinite(s.airflow) ? s.airflow : null;
  const db = q?.levelDb ?? null;
  const loud = !q?.known ? "—" : q.clip ? "ล้น" : !s?.speechDetected ? "เงียบ" : db !== null && db >= QUALITY_DEFAULTS.quietDb ? "พอดี" : "เบาไป";
  const change = conn === "connected" ? targetChange(session, targetOf(src)) : null;
  const row = (label: string, kind: string, fill: number, value: string) => (
    <div className="lab-live__row">
      <span>{label}</span>
      <span className={`lab-live__track is-${kind}`} aria-hidden="true">
        <i style={{ width: `${Math.min(100, Math.max(0, fill))}%` }} />
      </span>
      <b>{value}</b>
    </div>
  );
  return (
    <>
      <div className="lab-live">
        {row("เสียงออกจมูก", "nasal", pct ?? 0, pct === null ? "—" : `${Math.round(pct)}%`)}
        {row("ลมออกจมูก", "air", air ?? 0, air === null ? "—" : fmtNum(air))}
        {row("ความดัง", "level", db === null ? 0 : ((db + 70) / 70) * 100, loud)}
      </div>
      <div className="lab-quality">
        {!fresh || !q ? (
          <Quality tone="warn">{conn === "connected" ? "ไม่มีค่าใหม่" : conn === "connecting" ? "กำลังเชื่อมต่อ" : "ขาดการเชื่อมต่อ"}</Quality>
        ) : (
          <>
            <Quality tone={q.channels === "ok" ? "ok" : q.channels === "unknown" ? "off" : "warn"}>{q.channels === "ok" ? "ครบสองไมค์" : q.channels === "unknown" ? "ไม่ทราบสถานะไมค์" : CHANNEL_TEXT[q.channels]}</Quality>
            <Quality tone={q.clip ? "warn" : q.known ? "ok" : "off"}>{q.clip ? "สัญญาณล้น" : q.known ? "ไม่ล้น" : "ไม่ทราบระดับเสียง"}</Quality>
            <Quality tone={air === null ? "off" : "ok"}>{air === null ? "ไม่มีค่าลม" : "เซนเซอร์ลมต่ออยู่"}</Quality>
          </>
        )}
      </div>
      <div role="status">{change ? <p className="lab-note lab-note--warn">{CHANGE_TEXT[change]} ต่อเครื่องเดิม หรือเริ่มทั้งชุดใหม่</p> : null}</div>
      <p className={`lab-timer${startedAt === null ? "" : " is-on"}`}>
        {startedAt === null ? "ยังไม่ได้อัด" : <><span className="lab-rec-dot" aria-hidden="true" /> กำลังอัด {(Math.max(0, now - startedAt) / 1000).toFixed(1)} วินาที</>}
      </p>
    </>
  );
}

interface Recording {
  collector: TakeCollector;
  stop: () => void;
  startMs: number;
  startedAt: string;
  src: SignalSource;
  step: number;
}

function RecordBoxes({ session }: { session: LabSession }) {
  const cursor = session.cursor as { fitting: number; step: number };
  const plan = planSteps(session.config);
  const step = plan[cursor.step - 1];
  const blocks = session.config.plan === "blocks";
  const group = blocks ? plan.filter((p) => p.sentenceId === step.sentenceId) : plan;
  const usable = (s: LabSession, n: number) => {
    const t = activeTake(s, cursor.fitting, n);
    return t !== null && statsFor(s, t).problem === null;
  };
  const done = plan.every((p) => usable(session, p.step));
  const last = session.takes.filter((t) => t.fitting === cursor.fitting && !t.superseded).at(-1) ?? null;
  const nextSentence = plan.slice(cursor.step).find((p) => p.sentenceId !== step.sentenceId);
  const after = nextOpen(session).cursor;
  const demo = useSignalSource().kind === "mock";

  const recRef = useRef<Recording | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ text: string; warn: boolean } | null>(null);
  const recording = startedAt !== null;
  const mainRef = useRef<HTMLButtonElement>(null);
  const stopRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    // the button just pressed is disabled now: hand the keyboard to the one that comes next
    if (moveFocus.current) (recording ? stopRef : mainRef).current?.focus({ preventScroll: true });
    moveFocus.current = false;
  }, [recording, done]);

  useEffect(
    () => () => {
      recRef.current?.stop();
      recRef.current = null;
    },
    [],
  );

  const end = (): Recording | null => {
    const r = recRef.current;
    r?.stop();
    recRef.current = null;
    setStartedAt(null);
    return r;
  };

  const finish = (auto: boolean) => {
    const r = end();
    if (!r) return;
    // a device may say who it is only once per connection: a take without it belongs to the last one announced
    const known = targetOf(r.src);
    const take: NewTake = {
      id: newId("take"),
      fitting: cursor.fitting,
      step: r.step,
      startedAt: r.startedAt,
      durationMs: Math.round(performance.now() - r.startMs),
      source: sourceKindOf(r.src),
      deviceId: r.collector.deviceId() ?? known.deviceId,
      fw: r.collector.fw() ?? known.fw,
      missedPackets: r.collector.missedPackets(),
      rows: r.collector.rows(),
    };
    labStore().update((s) => {
      const added = addTake(s, take);
      const open = plan.find((p) => !usable(added, p.step));
      return open ? goTo(added, cursor.fitting, open.step) : added;
    });
    const saved = labStore().get().session?.takes.find((t) => t.id === take.id);
    if (!saved) {
      setNotice({ text: "รอบนี้ไม่ถูกบันทึก เพราะเครื่องหรือเฟิร์มแวร์ไม่ตรงกับตอนเริ่มชุด ต่อเครื่องเดิม หรือเริ่มทั้งชุดใหม่", warn: true });
      return;
    }
    const st = statsFor(session, saved);
    if (st.problem) setNotice({ text: `รอบนี้ไม่นับ: ${PROBLEM_TEXT[st.problem]}`, warn: true });
    else setNotice({ text: `เก็บแล้ว เฉลี่ยออกจมูก ${fmt1(st.mean)}%${auto ? " · หยุดเองเมื่อครบ 20 วินาที" : ""}${saved.missedPackets ? ` · ข้อมูลหาย ${saved.missedPackets} ชิ้น` : ""}`, warn: false });
  };

  const cancel = (text: string) => {
    if (end()) setNotice({ text, warn: true });
  };

  const start = (at: number) => {
    end();
    const src = signalSource();
    if (src.connection() !== "connected") return setNotice({ text: "ยังไม่ได้ต่อเครื่อง ต่อให้เสร็จก่อนแล้วกดเริ่ม", warn: true });
    const change = targetChange(session, targetOf(src));
    if (change) return setNotice(null); // the live box already says what does not match
    const startMs = performance.now();
    const collector = new TakeCollector(startMs);
    const lost = () => {
      if (src.connection() !== "connected") cancel("สัญญาณขาดระหว่างอัด รอบนี้ไม่ถูกบันทึก ให้อัดใหม่");
    };
    const unsubscribe = src.subscribe(lost);
    const stopFeed = pollingFeed(src, (sample, now) => {
      if (signalSource() !== src) return cancel("แหล่งสัญญาณเปลี่ยนระหว่างอัด รอบนี้ไม่ถูกบันทึก");
      collector.offer(sample, now);
      if (collector.full() || now - startMs >= MAX_TAKE_MS) finish(true);
    });
    recRef.current = {
      collector,
      stop: () => {
        unsubscribe();
        stopFeed();
      },
      startMs,
      startedAt: new Date().toISOString(),
      src,
      step: at,
    };
    if (at !== cursor.step) labStore().update((s) => goTo(s, cursor.fitting, at));
    setNotice(null);
    setStartedAt(startMs);
  };

  // a hidden tab throttles timers to ~1 per second: samples would be lost, so the take is dropped
  useOnHidden(() => cancel("หน้าจอถูกซ่อนระหว่างอัด รอบนี้ไม่ถูกบันทึก ให้อัดใหม่"));

  const pressStart = (at: number) => {
    moveFocus.current = true;
    start(at);
  };
  const pressStop = () => {
    moveFocus.current = true;
    finish(false);
  };
  const preset = (oralPercent: number) => mockSource.setParams({ pattern: "manual", oralPercent, speechMode: "on" });
  const turn = group.findIndex((p) => p.step === step.step) + 1;

  return (
    <>
      <section className="lab-box" aria-labelledby="lab-read">
        <h2 id="lab-read">
          อ่านประโยคนี้ด้วยเสียงปกติ <small>{blocks ? `ประโยค ${step.type === "oral" ? 1 : 2} จาก 2` : ""}</small>
        </h2>
        <div className="lab-sentence">
          <TypeTag type={step.type} />
          <span className="lab-sentence__text">{sentenceById(step.sentenceId)?.text}</span>
          <span className="lab-turns">
            {group.map((p) => (
              <i key={p.step} aria-hidden="true" className={recording && p.step === step.step ? "is-rec" : usable(session, p.step) ? "is-on" : ""} />
            ))}
            {blocks ? "รอบ" : "ประโยค"} {turn} จาก {group.length}
          </span>
        </div>
        <p className="lab-hint">{nextSentence ? `ประโยคถัดไป (${TYPE_LABEL[nextSentence.type]}): “${sentenceById(nextSentence.sentenceId)?.text}” · ` : ""}ประโยคจริงให้หมอเลือก</p>
      </section>

      <section className="lab-box" aria-labelledby="lab-now">
        <h2 id="lab-now">ค่าสด</h2>
        <LiveValues session={session} startedAt={startedAt} />
        <div className="lab-controls">
          {done && !recording ? (
            <button ref={mainRef} type="button" className="btn btn--primary" data-stage-focus="" onClick={() => labStore().update(nextOpen)}>
              {after ? `ไปใส่ครั้งที่ ${after.fitting}` : "ครบแล้ว ดูผล"} <Icon name="next" size={18} />
            </button>
          ) : (
            <button ref={mainRef} type="button" className={`btn ${recording ? "btn--secondary" : "btn--primary"}`} data-stage-focus="" disabled={recording} onClick={() => pressStart(cursor.step)}>
              <Icon name="mic" size={18} /> เริ่ม
            </button>
          )}
          <button ref={stopRef} type="button" className={`btn ${recording ? "btn--primary" : "btn--secondary"}`} disabled={!recording} onClick={pressStop}>
            <Icon name="pause" size={18} /> หยุด
          </button>
          <button type="button" className="btn btn--secondary" disabled={!recording && !last} onClick={() => pressStart(recording ? cursor.step : (last?.step ?? cursor.step))}>
            <Icon name="refresh" size={18} /> {recording ? "อัดใหม่" : "อัดรอบล่าสุดใหม่"}
          </button>
        </div>
        <div aria-live="polite">{notice ? <p className={`lab-note${notice.warn ? " lab-note--warn" : ""}`}>{notice.text}</p> : null}</div>
        {demo ? (
          <div className="lab-presets" role="group" aria-label="เสียงจำลองของโหมดสาธิต">
            <span>เสียงจำลอง</span>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => preset(80)}>
              ออกปาก 80%
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => preset(40)}>
              ออกปาก 40%
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => mockSource.setParams({ speechMode: "off" })}>
              ปิดเสียง
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}

/* ---------- right: results ---------- */

function ResultRow({ title, detail, result, session, demo }: { title: string; detail: string; result: RowResult; session: LabSession | null; demo: boolean }) {
  return (
    <li className={`lab-verdict is-${result}`}>
      <span className="lab-verdict__mark">
        <Icon name={result === "yes" ? "check" : result === "no" ? "alert" : "clock"} size={16} />
      </span>
      <span>
        {title}
        <small>{detail}</small>
      </span>
      <b>
        {rowResultText(result, session?.config.fittings ?? DEFAULT_CONFIG.fittings)}
        {demo && (result === "yes" || result === "no") ? " (สาธิต)" : ""}
      </b>
    </li>
  );
}

function ResultBox({ session, summary }: { session: LabSession | null; summary: LabSummary | null }) {
  const old = session !== null && session.config.plan !== "blocks";
  const c = session?.config.criteria ?? NO_CRITERIA;
  const demo = summary?.source === "demo" || summary?.source === "mixed";
  const rows = summary?.fittings ?? [];
  const blank = Array.from({ length: DEFAULT_CONFIG.fittings }, (_, i) => i + 1);
  const limit = (v: number | null) => (v === null ? "__" : fmtNum(v));
  const setCriteria = (p: Partial<Criteria>) => labStore().update((s) => ({ ...s, config: { ...s.config, criteria: clampCriteria({ ...s.config.criteria, ...p }) } }));
  const none = !session || session.takes.length === 0;
  const gap = summary?.complete && summary.minSeparation !== null ? ` · ห่างน้อยสุด ${fmt1(summary.minSeparation)}` : "";
  const ranges = [summary?.oral.range, summary?.nasal.range].filter((v): v is number => typeof v === "number");
  const spreadNote = summary?.complete && !old && ranges.length ? ` · ต่างกันมากสุด ${fmt1(Math.max(...ranges))}` : "";
  const air = (o: number | null, n: number | null) => (o === null && n === null ? "—" : `${fmt1(o)} / ${fmt1(n)}`);
  return (
    <section className="lab-box" aria-labelledby="lab-result">
      <h2 id="lab-result">
        สรุปผล <small>เติมเองหลังอัดแต่ละรอบ</small> {demo ? <SourceBadge kind="demo" /> : null}
      </h2>
      {old ? <p className="lab-note">ชุดนี้บันทึกด้วยขั้นตอนเดิม (สลับประโยค {session.config.perType} คู่) และเกณฑ์ตั้งต้นเดิมของต้นแบบ ไม่ใช่เกณฑ์ที่หมอตั้ง</p> : null}
      <div className="lab-table-wrap" role="region" aria-label="ตารางผลแต่ละครั้ง" tabIndex={0}>
        <table className="lab-table">
          <thead>
            <tr>
              <th rowSpan={2} scope="col">ใส่ครั้งที่</th>
              <th colSpan={2} scope="colgroup" className="is-oral">ไม่มีเสียงนาสิก</th>
              <th colSpan={2} scope="colgroup" className="is-nasal">เสียงนาสิกเยอะ</th>
              <th rowSpan={2} scope="col">ห่างกัน (จุด)</th>
              <th rowSpan={2} scope="col">ลมจมูกเฉลี่ย<small>ไม่มี / มีนาสิก</small></th>
            </tr>
            <tr>
              <th scope="col">ออกจมูก %</th>
              <th scope="col">SD</th>
              <th scope="col">ออกจมูก %</th>
              <th scope="col">SD</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.fitting} className={f.flagged ? "is-flag" : session?.cursor?.fitting === f.fitting ? "is-now" : undefined}>
                <th scope="row">
                  {f.fitting}
                  {f.flagged ? <small>ควรทำใหม่</small> : session?.cursor?.fitting === f.fitting ? <small>กำลังทำ</small> : null}
                </th>
                <td>{f.oralMean === null ? "รอ" : fmt1(f.oralMean)}</td>
                <td>{fmt1(f.oralSd)}</td>
                <td>{f.nasalMean === null ? "รอ" : fmt1(f.nasalMean)}</td>
                <td>{fmt1(f.nasalSd)}</td>
                <td>{fmt1(f.separation)}</td>
                <td>{air(f.oralAir, f.nasalAir)}</td>
              </tr>
            ))}
            {session ? null : blank.map((f) => (
              <tr key={f}>
                <th scope="row">{f}</th>
                <td>รอ</td><td>—</td><td>รอ</td><td>—</td><td>—</td><td>—</td>
              </tr>
            ))}
          </tbody>
          {summary && summary.oral.n > 0 ? (
            <tfoot>
              <tr>
                <th scope="row">
                  รวม<small>{summary.oral.n} ครั้งที่ครบ</small>
                </th>
                <td>{fmt1(summary.oral.mean)}</td>
                <td>{fmt1(summary.oral.sd)}</td>
                <td>{fmt1(summary.nasal.mean)}</td>
                <td>{fmt1(summary.nasal.sd)}</td>
                <td>
                  <small>น้อยสุด</small>
                  {fmt1(summary.minSeparation)}
                </td>
                <td>—</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <ul className="lab-verdicts">
        <ResultRow title="แยกสองชนิดประโยคได้ทุกครั้ง" detail={`ห่างกันอย่างน้อย ${limit(c.minSeparation)} จุด ทุกครั้งที่ใส่${gap}`} result={summary?.separationResult ?? "wait"} session={session} demo={demo} />
        <ResultRow title="ใส่ซ้ำแล้วค่าใกล้เดิม" detail={old ? `SD ข้ามครั้งไม่เกิน ${limit(c.maxSd)} จุด` : `ค่าเฉลี่ยแต่ละครั้งต่างกันไม่เกิน ${limit(c.maxRange)} จุด${spreadNote}`} result={summary?.repeatResult ?? "wait"} session={session} demo={demo} />
      </ul>
      {summary && session?.cursor === null && summary.reasons.length ? (
        <ul className="lab-reasons">
          {reasonLines(summary.reasons, c).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
      {session ? (
        <details className="lab-details">
          <summary>ตั้งเกณฑ์ · {CRITERIA_NOTE}</summary>
          <CriteriaFields key={session.id} criteria={c} old={old} onChange={setCriteria} />
        </details>
      ) : null}
      <button type="button" className="btn btn--secondary" disabled={none} onClick={() => session && download(takesFileName(session, new Date()), takesCsv(session))}>
        <Icon name="save" size={18} /> ส่งออก CSV
      </button>
      {session && summary && !none ? (
        <details className="lab-details">
          <summary>ทุกรอบที่อัด ({summary.takes.length}) และไฟล์แบบละเอียด</summary>
          <TakeList summary={summary} />
          <div className="lab-actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => download(csvFileName(session, "raw", new Date()), rawCsv(session))}>
              <Icon name="save" size={16} /> ค่าดิบทุกค่า
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => download(csvFileName(session, "summary", new Date()), summaryCsv(session, summary))}>
              <Icon name="save" size={16} /> สรุปทุกระดับ
            </button>
          </div>
          <details className="lab-details">
            <summary>คำอธิบายคอลัมน์</summary>
            <ColumnDocs title="ส่งออก CSV" cols={TAKE_COLUMNS} />
            <ColumnDocs title="ค่าดิบทุกค่า" cols={RAW_COLUMNS} />
            <ColumnDocs title="สรุปทุกระดับ" cols={SUMMARY_COLUMNS} />
          </details>
        </details>
      ) : null}
      {session ? <ClearRun /> : null}
    </section>
  );
}

function TakeList({ summary }: { summary: LabSummary }) {
  return (
    <div className="lab-table-wrap" role="region" aria-label="ทุกรอบที่อัด" tabIndex={0}>
      <table className="lab-table">
        <thead>
          <tr>
            <th scope="col">ใส่ครั้งที่</th>
            <th scope="col">ประโยค</th>
            <th scope="col">ออกจมูก %</th>
            <th scope="col">มีเสียงพูด / ทั้งหมด</th>
            <th scope="col">ใช้ในตาราง</th>
          </tr>
        </thead>
        <tbody>
          {summary.takes.map((t) => (
            <tr key={t.takeId} className={t.superseded ? "is-superseded" : undefined}>
              <td>{t.fitting}</td>
              <td className={`is-${t.sentenceType}`}>{sentenceById(t.sentenceId)?.text}</td>
              <td>{fmt1(t.mean)}</td>
              <td>
                {t.speechFrames} / {t.totalFrames}
              </td>
              <td>{t.superseded ? "ไม่ (อัดใหม่แล้ว)" : t.problem ? "ไม่ (สัญญาณใช้ไม่ได้)" : "ใช้"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClearRun() {
  const [asking, setAsking] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (asking) cancelRef.current?.focus();
    else if (wasAsking.current) askRef.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  if (!asking) {
    return (
      <button ref={askRef} type="button" className="btn btn--ghost btn--sm lab-clear" onClick={() => setAsking(true)}>
        <Icon name="refresh" size={16} /> เริ่มทั้งชุดใหม่
      </button>
    );
  }
  return (
    <div className="lab-confirm" role="alertdialog" aria-labelledby="lab-confirm-text">
      <p id="lab-confirm-text">ล้างผลทดสอบชุดนี้ออกจากเบราว์เซอร์นี้? ย้อนกลับไม่ได้ ถ้ายังต้องใช้ ให้ส่งออก CSV ก่อน (ข้อมูลเด็กไม่ถูกแตะ)</p>
      <div className="lab-actions">
        <button type="button" className="btn btn--danger-ghost" onClick={() => labStore().clear()}>
          <Icon name="trash" size={18} /> ล้างแล้วเริ่มใหม่
        </button>
        <button type="button" className="btn btn--secondary" ref={cancelRef} onClick={() => setAsking(false)}>
          ยกเลิก
        </button>
      </div>
    </div>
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

/* ---------- where the numbers come from ---------- */

function SourcePanel({ type }: { type: SentenceType | null }) {
  const src = useSignalSource();
  const conn = useConnection();
  const demo = src.kind === "mock";
  return (
    <section className="lab-box lab-source" aria-labelledby="lab-source-title">
      <h2 id="lab-source-title">
        แหล่งสัญญาณ <SourceBadge kind={demo ? "demo" : "device"} />
      </h2>
      {demo ? (
          <p>ตอนนี้ใช้สัญญาณจำลอง ทุกค่าที่อัดติดป้าย demo ทั้งบนจอและใน CSV ใช้ลองขั้นตอนเท่านั้น ไม่นับเป็นผลของเครื่อง</p>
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
  const summary = session ? summarize(session) : null;
  const cursor = session?.cursor ?? null;
  const fitting = session !== null && needsFitting(session);
  const type = session && cursor ? (planSteps(session.config)[cursor.step - 1]?.type ?? null) : null;

  const stage = !session ? "setup" : !cursor ? "done" : `${fitting ? "fit" : "read"}-${cursor.fitting}`;
  const leftRef = useRef<HTMLDivElement>(null);
  const shown = useRef(stage);
  useEffect(() => {
    if (shown.current === stage) return;
    shown.current = stage;
    // the pressed button is gone with its step: carry the keyboard on to the next one
    leftRef.current?.querySelector<HTMLElement>("[data-stage-focus]")?.focus();
  }, [stage]);

  return (
    <div className="lab">
      <StatusHeader session={session} summary={summary} />
      {session && !saved ? <p className="lab-note lab-note--warn">บันทึกลงเครื่องนี้ไม่ได้ (พื้นที่เต็มหรือถูกปิด) ข้อมูลยังอยู่จนกว่าจะปิดหน้า ให้ส่งออก CSV ก่อนปิด</p> : null}
      <main className="lab-cols2">
        <div className="lab-col" ref={leftRef}>
          {session && summary ? <FitTiles session={session} summary={summary} /> : <SetupBox />}
          {session && cursor ? fitting ? <PutOnBox fitting={cursor.fitting} again={session.refit === cursor.fitting} /> : <RecordBoxes key={cursor.fitting} session={session} /> : <WhoUnlocks />}
        </div>
        <div className="lab-col">
          <ResultBox session={session} summary={summary} />
          <SourcePanel type={type} />
          <footer className="lab-foot">
            <strong>{RESEARCH_NOTE}</strong> · ใช้กับผู้ใหญ่ที่อาสาทดสอบเท่านั้น ไม่เก็บชื่อจริง ไม่เก็บไฟล์เสียง · ผลบอกแค่ว่าเครื่องนี้แยกสองชนิดประโยคและอ่านซ้ำได้ใกล้เดิมหรือไม่ ไม่ได้เทียบกับเครื่องมาตรฐาน (เช่น Nasometer) · เก็บในเบราว์เซอร์นี้ที่ <code>{LAB_STORAGE_KEY}</code> แยกจากข้อมูลเด็ก
          </footer>
        </div>
      </main>
    </div>
  );
}
