import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { useGameLoop, useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playExample, stopExample } from "../lib/speech";
import { BuddyController, type BuddyControls } from "../three/buddy/buddyController";
import { BUDDY_TUNE, type AirHint, type BuddyState } from "../three/buddy/buddyDrive";
import { BUDDY_LOOKS, BUDDY_WHO } from "../three/buddy/buddyLook";
import { parseBuddyQuery } from "../three/buddy/buddyQuery";
import { BUDDY_WORDS, scriptFor, wordInfo } from "../three/buddy/buddyScript";
import { BuddyStage } from "../three/buddy/BuddyStage";
import { WordPicture } from "../three/buddy/WordPicture";
import "./BuddyLabScreen.css";

/**
 * #/buddy — ต้นแบบ “เพื่อนพูดเก่ง” (brief ข้อ 4.3) ให้พี่ปาล์มดูก่อน: ไม่มีลิงก์จากเมนู ไม่บันทึกข้อมูลเด็ก ไม่อัดเสียง
 * เพื่อน (กระต่าย/ลูกหมา) นั่งข้างน้อง พูดคำให้ดู (ปากขยับตามพยางค์ + ลมออกทางที่ถูก) แล้วชวนน้องพูดตาม
 * ตอนน้องพูด ลมบนหน้าเพื่อนมาจากค่าเทียบกันจมูก/ปาก (ไม่ใช่ความดังดิบ) และต้องดังถึงขั้นต่ำก่อน
 */
const STATE_LABEL: Record<BuddyState, string> = {
  idle: "รอ",
  modelSpeaking: "เพื่อนพูดให้ดู",
  listening: "ตาน้องพูด",
  success: "สำเร็จ",
  tryAgain: "ลองอีกที",
};
const STATES = Object.keys(STATE_LABEL) as BuddyState[];

/** Under the big round mic button (the child's side of the screen). */
const DOCK_LABEL: Record<BuddyState, string> = {
  idle: "ตาหนูพูด",
  modelSpeaking: "ฟังก่อนนะ",
  listening: "กำลังฟัง…",
  success: "เก่งมาก!",
  tryAgain: "ลองอีกทีนะ",
};

interface Preset {
  id: string;
  label: string;
  patch: Partial<BuddyControls>;
}

/** One-tap scenarios for the adult (all on the child's turn). */
const PRESETS: Preset[] = [
  { id: "oral", label: "พูดชัด ลมออกปาก", patch: { loud: 0.75, nasal: 15, air: 0 } },
  { id: "half", label: "ดังแต่ครึ่ง ๆ (50/50)", patch: { loud: 0.95, nasal: 50, air: 0 } },
  { id: "nasal", label: "เสียงขึ้นจมูกมาก", patch: { loud: 0.75, nasal: 75, air: 0 } },
  { id: "leak", label: "ลมรั่วออกจมูก", patch: { loud: 0.75, nasal: 18, air: 0.7 } },
  { id: "quiet", label: "เสียงเบาเกิน", patch: { loud: 0.2, nasal: 15, air: 0 } },
];

function Segmented<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: ReactNode }[]; onPick: (v: T) => void }) {
  return (
    <fieldset className="buddy-seg">
      <legend>{label}</legend>
      <div className="buddy-seg__row">
        {options.map((o) => (
          <button key={o.id} type="button" className="buddy-seg__btn" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Slider({ label, value, min, max, step, unit, mark, onChange, note }: { label: string; value: number; min: number; max: number; step: number; unit?: string; mark?: number; note?: string; onChange: (v: number) => void }) {
  const id = `buddy-${label}`;
  return (
    <div className="buddy-slider">
      <label htmlFor={id}>
        <span>{label}</span>
        <output htmlFor={id}>
          {unit === "%" ? Math.round(value) : value.toFixed(2)}
          {unit ?? ""}
        </output>
      </label>
      <div className="buddy-slider__track" style={mark !== undefined ? { ["--mark" as string]: `${((mark - min) / (max - min)) * 100}%` } : undefined}>
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        {mark !== undefined ? <span className="buddy-slider__mark" aria-hidden="true" /> : null}
      </div>
      {note ? <p className="buddy-slider__note">{note}</p> : null}
    </div>
  );
}

/** Speech bubble beside the buddy: picture + word (kept compact so it never covers the buddy's face). */
function Bubble({ state, word, onHear }: { state: BuddyState; word: string; onHear: () => void }) {
  const info = wordInfo(word);
  return (
    <div className={`buddy-bubble buddy-bubble--${state}`}>
      <div className="buddy-bubble__main">
        <span className="buddy-bubble__pic">
          {info ? <WordPicture id={info.picture} size={56} /> : null}
          {state === "success" ? (
            <svg className="buddy-bubble__badge" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="#ffc93c" stroke="#e0a400" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          ) : null}
        </span>
        <span className="buddy-bubble__word" lang="th">
          {word}
        </span>
        <button type="button" className="buddy-bubble__hear" onClick={onHear} aria-label={`ฟังคำว่า ${word}`}>
          <Icon name="speaker" size={22} />
        </button>
      </div>
    </div>
  );
}

/** What the buddy says, as one short line at the top of the child's dock (read aloud by screen readers). */
function Caption({ ctl, state, hint, name }: { ctl: BuddyController; state: BuddyState; hint: AirHint; name: string }) {
  const quiet = useRef<HTMLSpanElement>(null);
  useGameLoop(() => {
    const el = quiet.current;
    if (el) el.dataset.on = ctl.out.tooQuiet ? "1" : "0";
  }, state === "listening");
  let icon: ReactNode = (
    <span className="buddy-cap__icon" aria-hidden="true">
      <Icon name="speaker" size={16} />
    </span>
  );
  let line: ReactNode = `${name}: ฟังแล้วพูดตามนะ`;
  if (state === "modelSpeaking") line = `${name}: ฟังนะ…`;
  else if (state === "listening") {
    icon = (
      <span className="buddy-ear" aria-hidden="true">
        <Icon name="ear" size={18} />
      </span>
    );
    line = (
      <>
        ตาหนูพูดแล้ว {name}ฟังอยู่
        <span ref={quiet} className="buddy-bubble__quiet" data-on="0">
          ดังขึ้นอีกนิดนะ
        </span>
      </>
    );
  } else if (state === "success") line = `${name}: เก่งมาก! ลมออกทางปากเลย`;
  else if (state === "tryAgain") {
    if (hint === "nose") {
      icon = (
        <span className="buddy-hint-nose" aria-hidden="true">
          <Icon name="nose" size={18} />
        </span>
      );
      line = `${name}: ลมแอบออกจมูกนิดหนึ่ง ลองให้ลมออกทางปากนะ`;
    } else if (hint === "quiet") {
      icon = (
        <span className="buddy-ear" aria-hidden="true">
          <Icon name="ear" size={18} />
        </span>
      );
      line = `${name}: พูดดังขึ้นอีกนิด แล้วลองอีกทีนะ`;
    } else line = `${name}: ลองอีกทีนะ ฟังก่อนก็ได้`;
  }
  return (
    <p className={`buddy-cap buddy-cap--${state}`} role="status" aria-live="polite">
      {icon}
      <span>{line}</span>
    </p>
  );
}

/** Live numbers for the adult: what goes in and what the buddy shows (updated each frame without re-rendering). */
function Readout({ ctl }: { ctl: BuddyController }) {
  const ref = useRef<HTMLDListElement>(null);
  useGameLoop(() => {
    const el = ref.current;
    if (!el) return;
    const o = ctl.out;
    const set = (k: string, v: string) => {
      const n = el.querySelector(`[data-k="${k}"]`);
      if (n && n.textContent !== v) n.textContent = v;
    };
    const dev = ctl.c.source === "device";
    set("in", dev ? (ctl.device.fresh ? `ดัง ${ctl.device.live.loudness.toFixed(2)} · จมูก ${Math.round(ctl.device.live.nasalance)}%` : "ไม่มีสัญญาณ") : "แถบเลื่อน");
    set("gate", o.gate ? "ดังพอ นับเป็นการพูด" : o.tooQuiet ? "ได้ยิน แต่เบากว่าขั้นต่ำ" : "เงียบ");
    set("oral", o.oralPuff.toFixed(2));
    set("rings", o.nasalRings.toFixed(2));
    set("mist", o.nasalMist.toFixed(2));
    set("clean", o.cleanOral > 0.5 ? "ใช่" : "ไม่");
  }, true);
  return (
    <dl ref={ref} className="buddy-readout">
      <div>
        <dt>ค่าเข้า</dt>
        <dd data-k="in">–</dd>
      </div>
      <div>
        <dt>ขั้นต่ำ</dt>
        <dd data-k="gate">–</dd>
      </div>
      <div>
        <dt>ลมออกปาก</dt>
        <dd data-k="oral">–</dd>
      </div>
      <div>
        <dt>คลื่นเสียงจมูก</dt>
        <dd data-k="rings">–</dd>
      </div>
      <div>
        <dt>ควันลมจมูก</dt>
        <dd data-k="mist">–</dd>
      </div>
      <div>
        <dt>ลมออกปากล้วน</dt>
        <dd data-k="clean">–</dd>
      </div>
    </dl>
  );
}

function Legend() {
  return (
    <ul className="buddy-legend">
      <li>
        <svg viewBox="0 0 48 24" width="48" height="24" aria-hidden="true">
          <circle cx="8" cy="12" r="4" fill="#6f9cf6" opacity="0.7" />
          <circle cx="20" cy="12" r="6" fill="#6f9cf6" opacity="0.7" />
          <circle cx="36" cy="12" r="8" fill="#6f9cf6" opacity="0.7" />
        </svg>
        <span>
          <b>ลมออกปาก</b> ก้อนลมสีฟ้า (มีประกายดาวเมื่อออกปากล้วน ๆ)
        </span>
      </li>
      <li>
        <svg viewBox="0 0 48 24" width="48" height="24" aria-hidden="true">
          <circle cx="6" cy="12" r="4" fill="#ff9cbc" />
          <path d="M14 5 a9 9 0 0 1 0 14 M22 2 a13 13 0 0 1 0 20 M30 -1 a17 17 0 0 1 0 26" fill="none" stroke="#e8692a" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <span>
          <b>เสียงขึ้นจมูก</b> คลื่นเสียงสีส้มจากจมูก (โตตามค่า nasalance)
        </span>
      </li>
      <li>
        <svg viewBox="0 0 48 24" width="48" height="24" aria-hidden="true">
          <circle cx="6" cy="16" r="4" fill="#ff9cbc" />
          <circle cx="16" cy="12" r="4.5" fill="#f6a274" opacity="0.8" />
          <circle cx="26" cy="8" r="6" fill="#f6a274" opacity="0.7" />
          <circle cx="38" cy="6" r="5" fill="#f6a274" opacity="0.55" />
        </svg>
        <span>
          <b>ลมรั่วออกจมูก</b> ควันลมสีพีชลอยจากรูจมูก (ตามค่าลมจมูก แยกจากคลื่นเสียง)
        </span>
      </li>
    </ul>
  );
}

export function BuddyLabScreen() {
  const query = useMemo(() => parseBuddyQuery(window.location.hash), []);
  const osReduced = useReducedMotion();
  // reduced motion follows the device setting until the URL (?reduced=1|0) or the adult's checkbox picks a side
  const [reducedPick, setReducedPick] = useState<boolean | null>(query.reduced);
  const reduced = reducedPick ?? osReduced;
  const [ctl] = useState(() => new BuddyController({ ...query.controls, reduced }));
  const [ui, setUi] = useState<BuddyControls>(() => ctl.c);
  const [force2d, setForce2d] = useState(query.force2d);

  const set = (patch: Partial<BuddyControls>) => {
    ctl.set(patch);
    setUi({ ...ctl.c });
  };

  // the controller lives outside React (it is stepped every frame), so pushing the setting into it is a sync, not a render
  useEffect(() => {
    ctl.set({ reduced });
  }, [ctl, reduced]);

  useEffect(() => {
    const off = ctl.whenModelDone(() => {
      ctl.set({ state: "listening" });
      setUi({ ...ctl.c });
    });
    return () => {
      off();
      stopExample();
    };
  }, [ctl]);

  /** “พูดให้ฟัง”: the buddy says the word once (mouth timeline + device voice), then it is the child's turn. */
  const playModel = () => {
    set({ state: "modelSpeaking", loopModel: false, hold: null });
    void playExample(ctl.c.word);
  };
  const hear = () => void playExample(ctl.c.word);
  const nextWord = () => {
    const i = BUDDY_WORDS.findIndex((w) => w.word === ctl.c.word);
    stopExample();
    set({ word: BUDDY_WORDS[(i + 1) % BUDDY_WORDS.length].word, state: "idle", hold: null });
  };
  const script = scriptFor(ui.word);
  const look = BUDDY_LOOKS[ui.who];

  return (
    <div className={`kid-screen buddy-lab${reduced ? " is-reduced" : ""}`}>
      <div className="buddy-lab__frame">
        <header className="buddy-lab__bar">
          <button type="button" className="world-btn" onClick={() => navigate("home")} aria-label="กลับหน้าหลัก">
            <Icon name="back" size={22} />
          </button>
          <h1 className="buddy-lab__title">เพื่อนพูดเก่ง</h1>
          <span className="buddy-lab__tag">ต้นแบบ 4.3</span>
        </header>

        <div className="buddy-lab__grid">
          <div className="buddy-lab__play">
            <section className={`buddy-stage buddy-stage--${ui.state}`} aria-label={`${look.name} ยืนข้างหนู`}>
              <BuddyStage ctl={ctl} who={ui.who} force2d={force2d} active />
              <Bubble state={ui.state} word={ui.word} onHear={hear} />
            </section>
            <div className={`buddy-dock buddy-dock--${ui.state}`}>
              <Caption ctl={ctl} state={ui.state} hint={ui.hint} name={look.name} />
              <div className="buddy-dock__side">
                <button type="button" className="buddy-round" onClick={playModel} aria-label={`ให้${look.name}พูดคำว่า ${ui.word} ให้ฟัง`}>
                  <Icon name="speaker" size={26} />
                </button>
                <span aria-hidden="true">พูดให้ฟัง</span>
              </div>
              <div className="buddy-dock__main">
                <button type="button" className="buddy-mic" onClick={() => set({ state: "listening", hold: null })} aria-pressed={ui.state === "listening"} aria-label="ถึงตาหนูพูด">
                  <Icon name={ui.state === "success" ? "star" : "mic"} size={40} />
                </button>
                <span className="buddy-dock__label" aria-live="polite">
                  {DOCK_LABEL[ui.state]}
                </span>
              </div>
              <div className="buddy-dock__side">
                <button type="button" className="buddy-round" onClick={nextWord} aria-label="คำต่อไป">
                  <Icon name="next" size={26} />
                </button>
                <span aria-hidden="true">คำต่อไป</span>
              </div>
            </div>
            <Legend />
          </div>

          <aside className="buddy-panel" aria-label="ปรับค่าทดลอง สำหรับผู้ใหญ่">
            <h2 className="buddy-panel__title">ปรับค่าทดลอง (ผู้ใหญ่)</h2>
            <Segmented label="สถานะ" value={ui.state} options={STATES.map((s) => ({ id: s, label: STATE_LABEL[s] }))} onPick={(s) => set({ state: s, loopModel: true })} />
            <div className="buddy-panel__two">
              <Segmented label="ตัวละคร" value={ui.who} options={BUDDY_WHO.map((w) => ({ id: w, label: BUDDY_LOOKS[w].name }))} onPick={(w) => set({ who: w })} />
              <Segmented label="คำ" value={ui.word} options={BUDDY_WORDS.map((w) => ({ id: w.word, label: w.word }))} onPick={(w) => set({ word: w })} />
            </div>

            <h3 className="buddy-panel__sub">เสียงของน้อง (ตอน “ตาน้องพูด”)</h3>
            <Segmented
              label="ค่ามาจาก"
              value={ui.source}
              options={[
                { id: "sliders", label: "แถบเลื่อน" },
                { id: "device", label: "อุปกรณ์ / โหมดสาธิต" },
              ]}
              onPick={(s) => set({ source: s })}
            />
            <div className="buddy-presets">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className="buddy-chip" onClick={() => set({ ...p.patch, state: "listening", source: "sliders", hold: null })}>
                  {p.label}
                </button>
              ))}
            </div>
            <Slider label="ความดัง" value={ui.loud} min={0} max={1} step={0.01} mark={BUDDY_TUNE.minLoud} onChange={(v) => set({ loud: v })} note="ขีดตั้ง = ขั้นต่ำ ต่ำกว่านี้ไม่มีลมขึ้นเลย" />
            <Slider label="เสียงขึ้นจมูก (nasalance)" value={ui.nasal} min={0} max={100} step={1} unit="%" mark={BUDDY_TUNE.nasalTarget} onChange={(v) => set({ nasal: v })} note="ขีดตั้ง = เกณฑ์คำปาก (100 − เกณฑ์ปาก 70)" />
            <Slider
              label="ลมรั่วออกจมูก"
              value={ui.air}
              min={0}
              max={1}
              step={0.01}
              mark={BUDDY_TUNE.airMin}
              onChange={(v) => set({ air: v })}
              note={ui.source === "device" ? "ใช้แถบนี้แทน เมื่ออุปกรณ์ไม่ส่งช่อง airflow (เครื่องที่ยังไม่มีเซนเซอร์ลม)" : undefined}
            />
            <label className="buddy-check">
              <input type="checkbox" checked={ui.rhythm} onChange={(e) => set({ rhythm: e.target.checked })} /> พูดเป็นจังหวะ (ปากขยับ ลมเป็นช่วง)
            </label>
            <Readout ctl={ctl} />

            <h3 className="buddy-panel__sub">ตอน “ลองอีกที” บอกว่า</h3>
            <Segmented
              label="จุดที่ลมออก"
              value={ui.hint ?? "none"}
              options={[
                { id: "nose", label: "ลมออกจมูก" },
                { id: "quiet", label: "เสียงเบาไป" },
                { id: "none", label: "ไม่ระบุ" },
              ]}
              onPick={(h) => set({ hint: h === "none" ? null : (h as AirHint), state: "tryAgain", hold: null })}
            />

            <h3 className="buddy-panel__sub">ดูทีละช่วง</h3>
            <Slider
              label={ui.state === "modelSpeaking" ? `เวลาในคำ “${ui.word}” (วินาที)` : "เวลาในสถานะ (วินาที)"}
              value={ui.hold ?? 0}
              min={0}
              max={ui.state === "modelSpeaking" ? script.duration : 1.5}
              step={0.01}
              onChange={(v) => set({ hold: v })}
              note={ui.hold === null ? "กำลังเล่นตามเวลาจริง" : "ภาพค้างไว้ที่เวลานี้"}
            />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ hold: null })} disabled={ui.hold === null}>
              <Icon name="play" size={18} /> เล่นต่อ
            </button>

            <h3 className="buddy-panel__sub">การแสดงผล</h3>
            <label className="buddy-check">
              <input type="checkbox" checked={reduced} onChange={(e) => setReducedPick(e.target.checked)} /> ลดการเคลื่อนไหว (เครื่องหมายนิ่ง ไม่มีลมพุ่ง)
            </label>
            <label className="buddy-check">
              <input type="checkbox" checked={force2d} onChange={(e) => setForce2d(e.target.checked)} /> ภาพ 2D (แบบเครื่องที่ไม่มี WebGL)
            </label>
            <p className="buddy-panel__note">
              ภาพลมใช้ค่าเทียบกันจมูก/ปาก ไม่ใช่ความดังดิบ: พูดเบาหรือดังภาพเท่ากัน แต่ต้องดังเกินขั้นต่ำก่อน · เสียงตัวอย่างเป็นเสียงสังเคราะห์ของเครื่อง
              (ชั่วคราว ยังไม่ใช่เสียงที่หมออนุมัติ) · หน้านี้ไม่บันทึกและไม่อัดเสียง
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default BuddyLabScreen;
