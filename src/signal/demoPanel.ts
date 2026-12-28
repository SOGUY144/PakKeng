import type { AirflowPattern, MockParams } from "./MockSignalSource";

/** What the demo panel shows and sets (mockup E). Every number here is simulated and chosen for trying the screens. */

export const AIR_BUTTONS: readonly { id: AirflowPattern; label: string }[] = [
  { id: "still", label: "ไม่มี" },
  { id: "leak", label: "พ่นตอน ป ต ก" },
  { id: "steady", label: "รั่วตลอด" },
  { id: "breath", label: "หายใจระหว่างคำ" },
];

const AIR_START = 40;

export function pickAirPattern(p: MockParams, id: AirflowPattern): Partial<MockParams> {
  return id !== "still" && p.airflowLevel === 0 ? { airflowPattern: id, airflowLevel: AIR_START } : { airflowPattern: id };
}

export interface DemoPreset {
  id: string;
  label: string;
  set: Partial<MockParams>;
}

export const DEMO_PRESETS: readonly DemoPreset[] = [
  { id: "clear", label: "พูดชัด", set: { pattern: "manual", oralPercent: 80, airflowPattern: "still" } },
  { id: "nasal", label: "เสียงขึ้นจมูก", set: { pattern: "manual", oralPercent: 40, airflowPattern: "still" } },
  { id: "puff", label: "ลมรั่วตอน ป", set: { pattern: "manual", oralPercent: 80, airflowPattern: "leak", airflowLevel: 60 } },
  { id: "both", label: "ทั้งสองอย่าง", set: { pattern: "manual", oralPercent: 40, airflowPattern: "leak", airflowLevel: 60 } },
  { id: "silent", label: "เงียบ", set: { pattern: "manual", oralPercent: 75, airflowPattern: "still", speechMode: "off", holding: false } },
];

export function isPreset(p: MockParams, preset: DemoPreset): boolean {
  return (Object.keys(preset.set) as (keyof MockParams)[]).every((k) => k === "holding" || p[k] === preset.set[k]);
}

/** Oral % on screen: the slider's, or the live one while the value moves by itself. */
export function shownOral(p: MockParams, liveNasal: number | null): number {
  return p.pattern === "manual" || liveNasal === null ? p.oralPercent : Math.round(100 - liveNasal);
}

/** Strength of the simulated nasal airflow while speaking; null = no value from a sensor (never 0). */
export function shownAir(p: MockParams): number | null {
  if (p.airflowSensor !== "on" || p.airflowPattern === "none") return null;
  if (p.airflowPattern === "still") return 0;
  if (p.airflowPattern === "voice") return Math.round((p.airflowLevel * (100 - p.oralPercent)) / 100);
  return p.airflowLevel;
}

export function demoFaults(p: MockParams): string[] {
  const out: string[] = [];
  if (!p.linkUp) out.push("ตัดการเชื่อมต่อ");
  if (p.channels !== "both") out.push(p.channels === "nasal-missing" ? "ไมค์บน (จมูก) หลุด" : "ไมค์ล่าง (ปาก) หลุด");
  if (p.level !== "normal") out.push(p.level === "quiet" ? "เสียงเบาเกินไป" : "เสียงดังจนล้น");
  if (p.airflowSensor !== "on") out.push(p.airflowSensor === "lost" ? "เซนเซอร์ลมหลุด" : "เครื่องไม่มีเซนเซอร์ลม");
  return out;
}

export interface AirPoint {
  t: number;
  /** null = the packet carried no airflow value. */
  v: number | null;
}

export const SPARK_MS = 3000;
const PAD = 2;

/** SVG path of the last 3 seconds, 0–100 from bottom to top. A packet without a value breaks the line. */
export function sparkPath(points: readonly AirPoint[], now: number, w: number, h: number): string {
  const r = (v: number) => Math.round(v * 10) / 10;
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.t < now - SPARK_MS) continue;
    if (p.v === null) {
      pen = false;
      continue;
    }
    const x = r(((p.t - (now - SPARK_MS)) / SPARK_MS) * w);
    const y = r(h - PAD - (Math.min(100, Math.max(0, p.v)) / 100) * (h - 2 * PAD));
    d += `${pen ? "L" : "M"}${x} ${y}`;
    pen = true;
  }
  return d;
}
