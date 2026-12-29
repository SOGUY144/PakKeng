import { useEffect, useRef, useState, type ReactNode } from "react";
import { RESEARCH_NOTE } from "../data/copy";
import { isPlaying, subscribePlaying } from "../lib/speech";
import { mockSource, switchToDemo, useConnection, useMockParams, useSignalSource } from "../signal/mock";
import { AIR_BUTTONS, DEMO_PRESETS, demoFaults, isPreset, pickAirPattern, shownAir, shownOral } from "../signal/demoPanel";
import type { AirflowSensor, MicChannels, SpeechMode, ValuePattern, VoiceLevel } from "../signal/MockSignalSource";
import { renderDelayStats } from "../signal/latency";
import { useMotionPref } from "../lib/hooks";
import { setMotionPref, type MotionPref } from "../lib/motion";
import { setGfxPref, stageMode, TIER_LABEL, useGfx, type GfxPref, type GfxState } from "../three/gfx";
import { AirSpark } from "./AirSpark";
import { Icon } from "./Icon";

interface DemoPanelProps {
  /** Which value the active screen judges, so "oscillate" hovers around the right threshold. */
  target: { kind: "oral" | "nasal"; threshold: number };
  hint?: string;
  children?: ReactNode;
}

const SPEECH: { id: SpeechMode; label: string }[] = [
  { id: "off", label: "ไม่มีเสียง" },
  { id: "on", label: "มีเสียง" },
  { id: "bursts", label: "เป็นช่วง ๆ" },
];

const PATTERNS: { id: ValuePattern; label: string }[] = [
  { id: "manual", label: "ตามแถบเลื่อน" },
  { id: "ramp", label: "ค่อย ๆ เปลี่ยน" },
  { id: "oscillate", label: "แกว่งใกล้เกณฑ์" },
];

const LEVELS: { id: VoiceLevel; label: string }[] = [
  { id: "normal", label: "ปกติ" },
  { id: "quiet", label: "เบาเกินไป" },
  { id: "loud", label: "ดังจนล้น" },
];

const CHANNELS: { id: MicChannels; label: string }[] = [
  { id: "both", label: "ครบสองช่อง" },
  { id: "nasal-missing", label: "ไมค์บน (จมูก) หลุด" },
  { id: "oral-missing", label: "ไมค์ล่าง (ปาก) หลุด" },
];

const SENSORS: { id: AirflowSensor; label: string }[] = [
  { id: "on", label: "ต่ออยู่" },
  { id: "lost", label: "หลุด" },
  { id: "none", label: "เครื่องไม่มี" },
];

const GFX: { id: GfxPref; label: string }[] = [
  { id: "auto", label: "อัตโนมัติ" },
  { id: "high", label: "3D สูง" },
  { id: "low", label: "3D ประหยัด" },
  { id: "2d", label: "2D" },
];

const MOTION: { id: MotionPref; label: string }[] = [
  { id: "system", label: "ตามเครื่อง" },
  { id: "reduce", label: "ลดลง" },
  { id: "full", label: "เต็ม" },
];

function gfxText(g: GfxState): string {
  const mode = stageMode(g);
  if (mode.kind === "2d") {
    return mode.reason === "pref" ? "แสดงแบบ 2D" : mode.reason === "no-webgl" ? "เบราว์เซอร์นี้ไม่มี WebGL → 2D" : `${mode.message ?? "3D มีปัญหา"} → 2D`;
  }
  const st = g.stats;
  const tier = `3D ระดับ${TIER_LABEL[mode.tier]}${g.pref === "auto" ? " (เลือกอัตโนมัติ)" : ""}`;
  if (!st) return `${tier} · กำลังวัดเฟรม…`;
  return `${tier} · ${st.fps} fps · ${st.calls} draw calls · ${(st.triangles / 1000).toFixed(1)}k สามเหลี่ยม · pixel ratio ${st.dpr}`;
}

/** Folded or not, kept while moving between screens. */
let folded = false;

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "SUMMARY", "A"].includes(t.tagName);
}

export function DemoPanel(props: DemoPanelProps) {
  const src = useSignalSource();
  if (src.kind !== "mock") {
    return (
      <aside className="demo" aria-label="เครื่องมือเดโม">
        <div className="demo__head">
          <span className="demo__title">ใช้อุปกรณ์จริงอยู่ (ESP32)</span>
        </div>
        <p className="demo__hint">เครื่องมือจำลองสัญญาณปิดอยู่ ค่าทั้งหมดมาจากอุปกรณ์</p>
        <button type="button" className="btn btn--secondary btn--sm" onClick={switchToDemo}>
          กลับไปโหมดสาธิต
        </button>
      </aside>
    );
  }
  return <MockControls {...props} />;
}

/** The simulated device keeps following the screen, and Space keeps "speaking", whether or not the panel is on screen. */
function useDemoSignals(target: DemoPanelProps["target"]) {
  const oscCenter = target.kind === "oral" ? target.threshold : 100 - target.threshold;
  useEffect(() => {
    mockSource.setParams({ oscillateCenter: oscCenter });
  }, [oscCenter]);

  // "Speaker leaks into the mics" demo: follow the example player so the leak lasts exactly as long as playback.
  useEffect(
    () =>
      subscribePlaying(() => {
        mockSource.setParams({ speaker: isPlaying() });
      }),
    [],
  );

  // Space = hold to speak (ignored while typing or when a control has focus).
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || isTypingTarget(e.target)) return;
      e.preventDefault();
      mockSource.setParams({ holding: true });
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (mockSource.getParams().holding) mockSource.setParams({ holding: false });
    };
    const blur = () => mockSource.setParams({ holding: false });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      if (mockSource.getParams().holding) mockSource.setParams({ holding: false });
    };
  }, []);
}

/** For a screen that keeps the panel behind the adult's button: "กดค้าง" stands in for the child's voice (Space works too). */
export function DemoVoice({ target, hidden }: { target: DemoPanelProps["target"]; hidden: boolean }) {
  useDemoSignals(target);
  const params = useMockParams();
  // the button goes away under a finger that still holds it: nobody would let go
  useEffect(() => {
    if (hidden) mockSource.setParams({ holding: false });
  }, [hidden]);
  if (hidden) return null;
  return (
    <div className="demo-voice">
      <small>
        <Icon name="user" size={16} /> ผู้ใหญ่ · โหมดสาธิต
      </small>
      <HoldButton holding={params.holding} className="demo-voice__hold">
        {params.holding ? "กำลังพูด…" : "กดค้างแทนเสียงน้อง"}
      </HoldButton>
    </div>
  );
}

function HoldButton({ holding, className, children }: { holding: boolean; className: string; children: ReactNode }) {
  const hold = (on: boolean) => mockSource.setParams({ holding: on });
  return (
    <button
      type="button"
      className={`${className}${holding ? " is-active" : ""}`}
      aria-pressed={holding}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onLostPointerCapture={() => hold(false)}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          hold(true);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") hold(false);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon name="hand" size={20} />
      {children}
    </button>
  );
}

function MockControls({ target, hint, children }: DemoPanelProps) {
  const params = useMockParams();
  const conn = useConnection();
  const gfx = useGfx();
  const motion = useMotionPref();
  const [mini, setMini] = useState(folded);
  const foldBtn = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);

  useDemoSignals(target);

  // the button that folds the panel goes away with it: focus moves on to its counterpart
  useEffect(() => {
    if (moved.current) foldBtn.current?.focus();
    moved.current = false;
  }, [mini]);
  const fold = (on: boolean) => {
    folded = on;
    moved.current = true;
    mockSource.setParams({ holding: false });
    setMini(on);
  };

  const oral = shownOral(params, mockSource.latest()?.nasalPercent ?? null);
  const air = shownAir(params);
  const faults = demoFaults(params);
  const airOff = params.airflowPattern === "still" || params.airflowSensor !== "on";
  const stats = renderDelayStats();

  if (mini) {
    return (
      <aside className="demo demo--mini" aria-label="เครื่องมือเดโม (ย่ออยู่)">
        <span className="demo__title">เดโม</span>
        <span className="demo__bars" role="img" aria-label={`ค่าจำลอง: เสียงออกปาก ${oral}% เสียงออกจมูก ${100 - oral}% ลมออกจมูก ${air ?? "ไม่มีค่า"}`}>
          <i className="is-oral" style={{ height: `${oral}%` }} />
          <i className="is-nasal" style={{ height: `${100 - oral}%` }} />
          <i className="is-air" style={{ height: `${air ?? 0}%` }} />
        </span>
        <button ref={foldBtn} type="button" className="btn btn--secondary btn--sm" onClick={() => fold(false)}>
          <Icon name="sliders" size={18} /> เปิดแผงเดโม
        </button>
        {children}
      </aside>
    );
  }

  return (
    <aside className="demo" aria-label="เครื่องมือเดโม">
      <div className="demo__head">
        <span className="demo__title">จำลองสัญญาณจากอุปกรณ์</span>
        <span className="badge badge--demo">เดโม · ไม่ใช่ค่าจริง</span>
        <button ref={foldBtn} type="button" className="demo__fold" onClick={() => fold(true)} aria-label="ย่อแผงเดโม">
          <Icon name="close" size={20} />
        </button>
      </div>
      {hint ? <p className="demo__hint">{hint}</p> : null}

      <output htmlFor="demo-oral demo-air" className="demo__readout">
        <span className="demo__stat demo__stat--oral">
          <small>
            เสียง<span>ออกปาก</span>
          </small>
          <strong>{oral}%</strong>
        </span>
        <span className="demo__stat demo__stat--nasal">
          <small>
            เสียง<span>ออกจมูก</span>
          </small>
          <strong>{100 - oral}%</strong>
        </span>
        <span className="demo__stat demo__stat--air">
          <small>
            ลม<span>ออกจมูก</span>
          </small>
          <strong>{air ?? "—"}</strong>
        </span>
      </output>
      <label htmlFor="demo-oral" className="demo__label">
        เสียงปาก / เสียงจมูก <span className="sr-only">(จำลอง)</span>
      </label>
      <input
        id="demo-oral"
        className="range range--split"
        type="range"
        min={0}
        max={100}
        step={1}
        value={oral}
        disabled={params.pattern !== "manual"}
        style={{ ["--pct" as string]: `${oral}%` }}
        onChange={(e) => mockSource.setParams({ oralPercent: Number(e.target.value) })}
        aria-describedby="demo-oral-note"
      />
      {/* plain ink: the track's own blue/orange already says which side is which */}
      <div className="demo__ends" aria-hidden="true">
        <span>← เสียงออกจมูกมาก</span>
        <span>เสียงออกปากมาก →</span>
      </div>
      <p id="demo-oral-note" className="sr-only">
        เสียงออกจมูกคำนวณจาก 100 ลบค่าเสียงออกปาก
      </p>

      <section className="demo__air" aria-labelledby="demo-air-title">
        <h4 id="demo-air-title" className="demo__airtitle">
          <Icon name="wind" size={18} /> ลมออกจมูก (เซนเซอร์ลม)
        </h4>
        <div className="demo__group">
          <label htmlFor="demo-air" className="demo__label">
            แรงลม <small>หน่วยจำลอง 0–100 · ไม่ใช่ ml/s</small>
          </label>
          <input
            id="demo-air"
            className="range range--air"
            type="range"
            min={0}
            max={100}
            step={1}
            value={airOff ? 0 : params.airflowLevel}
            disabled={airOff}
            style={{ ["--pct" as string]: `${airOff ? 0 : params.airflowLevel}%` }}
            onChange={(e) => mockSource.setParams({ airflowLevel: Number(e.target.value) })}
          />
          <div className="demo__ends" aria-hidden="true">
            <span>ไม่มีลม</span>
            <span>ลมออกมาก</span>
          </div>
        </div>
        <div className="demo__group">
          <span className="demo__label">จังหวะลม</span>
          <div className="seg demo__two" role="group" aria-label="จังหวะลม (จำลอง)">
            {AIR_BUTTONS.map((b) => (
              <button key={b.id} type="button" className="seg__btn" aria-pressed={params.airflowPattern === b.id} onClick={() => mockSource.setParams(pickAirPattern(params, b.id))}>
                {b.label}
              </button>
            ))}
          </div>
          {params.airflowPattern === "voice" ? <span className="demo__meta">ยังไม่ได้เลือก: ลมออกมากน้อยตามเสียงจมูกตอนพูด (ค่าตั้งต้น)</span> : null}
        </div>
        <AirSpark off={params.airflowSensor !== "on" ? "ไม่มีค่าลม" : conn !== "connected" ? "ไม่ได้เชื่อมต่อ" : null} />
        <p className="demo__legend">
          <svg viewBox="0 0 34 30" width="34" height="30" aria-hidden="true">
            <ellipse cx="17" cy="20" rx="7" ry="5" />
            <circle cx="12" cy="9" r="4" />
            <circle cx="22" cy="6" r="3" />
          </svg>
          <span>
            ในบทเรียนครูพาพูด ลมออกจมูก = <b>หมอกส้มลอยจากจมูก</b>กระต่าย ต่างจาก<b>วงส้ม</b>ที่หมายถึงเสียงขึ้นจมูก
          </span>
        </p>
      </section>

      <div className="demo__group">
        <span className="demo__label">ตั้งค่าด่วน (เปลี่ยนทั้ง 3 ค่าพร้อมกัน)</span>
        <div className="demo__presets" role="group" aria-label="ตั้งค่าด่วน (จำลอง)">
          {DEMO_PRESETS.map((p) => (
            <button key={p.id} type="button" className="demo__preset" aria-pressed={isPreset(params, p)} onClick={() => mockSource.setParams(p.set)}>
              {p.label}
            </button>
          ))}
        </div>
        {faults.length > 0 ? (
          <p className="demo__faults" role="status">
            <Icon name="info" size={16} /> กำลังจำลองปัญหาอยู่ด้วย: {faults.join(" · ")} (แก้ได้ในตัวเลือกทดสอบเพิ่ม)
          </p>
        ) : null}
      </div>

      <div className="demo__group">
        <span className="demo__label">เสียงพูด</span>
        <div className="seg seg--fill" role="group" aria-label="เสียงพูด (จำลอง)">
          {SPEECH.map((s) => (
            <button
              key={s.id}
              type="button"
              className="seg__btn"
              aria-pressed={params.speechMode === s.id}
              onClick={() => mockSource.setParams({ speechMode: s.id })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <HoldButton holding={params.holding} className="btn btn--block demo__hold">
        {params.holding ? "กำลังพูด…" : "กดค้างเพื่อพูด"}
      </HoldButton>

      <details className="demo__more">
        <summary>ตัวเลือกทดสอบเพิ่ม</summary>
        <div className="demo__group">
          <span className="demo__label">เซนเซอร์ลม (จำลอง)</span>
          <div className="seg" role="group" aria-label="เซนเซอร์ลม (จำลอง)">
            {SENSORS.map((o) => (
              <button key={o.id} type="button" className="seg__btn" aria-pressed={params.airflowSensor === o.id} onClick={() => mockSource.setParams({ airflowSensor: o.id })}>
                {o.label}
              </button>
            ))}
          </div>
          <span className="demo__meta">ถ้าเซนเซอร์ลมหลุดหรือไม่มี เกมยังเล่นได้ด้วย 2 ค่าเดิม และไม่มีหมอกจากจมูก</span>
        </div>
        <div className="demo__group">
          <span className="demo__label">รูปแบบค่า</span>
          <div className="seg" role="group" aria-label="รูปแบบค่า (จำลอง)">
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="seg__btn"
                aria-pressed={params.pattern === p.id}
                onClick={() => mockSource.setParams({ pattern: p.id })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="demo__group">
          <span className="demo__label">การเชื่อมต่อ (จำลอง)</span>
          <div className="seg" role="group" aria-label="การเชื่อมต่อ (จำลอง)">
            <button
              type="button"
              className="seg__btn"
              aria-pressed={params.linkUp}
              onClick={() => mockSource.setParams({ linkUp: true })}
            >
              <Icon name="plug" size={16} /> เชื่อมต่อ
            </button>
            <button
              type="button"
              className="seg__btn"
              aria-pressed={!params.linkUp}
              onClick={() => mockSource.setParams({ linkUp: false })}
            >
              <Icon name="unplug" size={16} /> ตัดการเชื่อมต่อ
            </button>
          </div>
          <span className="demo__meta">
            สถานะ: {conn === "connected" ? "เชื่อมต่อแล้ว" : conn === "connecting" ? "กำลังเชื่อมต่อ…" : "ขาดการเชื่อมต่อ"}
          </span>
        </div>
        <div className="demo__group">
          <span className="demo__label">ความดังเสียงที่ไมค์ (จำลอง)</span>
          <div className="seg" role="group" aria-label="ความดังเสียงที่ไมค์ (จำลอง)">
            {LEVELS.map((o) => (
              <button key={o.id} type="button" className="seg__btn" aria-pressed={params.level === o.id} onClick={() => mockSource.setParams({ level: o.id })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="demo__group">
          <span className="demo__label">ช่องไมค์ (จำลอง)</span>
          <div className="seg seg--wrap" role="group" aria-label="ช่องไมค์ (จำลอง)">
            {CHANNELS.map((o) => (
              <button key={o.id} type="button" className="seg__btn" aria-pressed={params.channels === o.id} onClick={() => mockSource.setParams({ channels: o.id })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <label className="demo__check">
          <input type="checkbox" checked={params.leak} onChange={(e) => mockSource.setParams({ leak: e.target.checked })} />
          จำลองเสียงลำโพงรั่วเข้าไมค์ระหว่างเล่นเสียงตัวอย่าง (เกมต้องไม่นับ)
        </label>
        <div className="demo__group">
          <span className="demo__label">ภาพฉากเกม</span>
          <div className="seg" role="group" aria-label="ภาพฉากเกม">
            {GFX.map((o) => (
              <button key={o.id} type="button" className="seg__btn" aria-pressed={gfx.pref === o.id} onClick={() => setGfxPref(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
          <span className="demo__meta">{gfxText(gfx)}</span>
        </div>
        <div className="demo__group">
          <span className="demo__label">ภาพเคลื่อนไหว</span>
          <div className="seg" role="group" aria-label="ภาพเคลื่อนไหว">
            {MOTION.map((o) => (
              <button key={o.id} type="button" className="seg__btn" aria-pressed={motion === o.id} onClick={() => setMotionPref(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
          <span className="demo__meta">“ตามเครื่อง” ใช้ค่าลดการเคลื่อนไหวของระบบปฏิบัติการ</span>
        </div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => mockSource.reset()}>
          <Icon name="refresh" size={16} /> รีเซ็ตเครื่องมือเดโม
        </button>
        <p className="demo__meta">
          {stats
            ? `อายุข้อมูล mock ขณะวาดจอ: p50 ${Math.round(stats.p50)} ms · p95 ${Math.round(stats.p95)} ms`
            : "อายุข้อมูล mock ขณะวาดจอ: กำลังเก็บค่า…"}
          <br />
          วัดเฉพาะ mock → หน้าจอ ไม่ใช่เวลาตอบสนองของอุปกรณ์จริง (ยังไม่มีการวัด)
        </p>
      </details>
      <p className="demo__meta">
        <strong>{RESEARCH_NOTE}</strong> · ค่าในแผงนี้สมมุติขึ้นเพื่อทดลองหน้าจอ
      </p>
      {children}
    </aside>
  );
}
