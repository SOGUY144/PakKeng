import type { RawRow } from "./types";

/**
 * ตัวรับค่าดิบระหว่างอัดหนึ่งครั้ง (adapter ของเครื่องมือทดสอบ)
 *
 * วันนี้แหล่งสัญญาณมีแค่ latest() (ค่าล่าสุด) จึงใช้ pollingFeed ถามทุก ~5 ms แล้วให้ TakeCollector
 * เก็บเฉพาะค่าที่ใหม่จริง (ดูจาก object ที่ต่างกัน และ seq เมื่ออุปกรณ์ส่งมา) — ถ้ามีสองแพ็กเก็ตมาถึงภายในรอบถามเดียว
 * แพ็กเก็ตแรกจะหาย จึงนับแพ็กเก็ตที่หายจาก seq ให้เห็นในผล เมื่อแหล่งสัญญาณส่งค่าทีละแพ็กเก็ตได้แล้ว
 * ให้เปลี่ยนแค่ตัว feed ไปเรียก collector.offer() ทุกแพ็กเก็ต ส่วนอื่นไม่ต้องแก้
 *
 * อ่านทุกช่องแบบระวัง: ช่องที่ไม่มีหรือชนิดไม่ถูกจะไม่ถูกบันทึก (ไม่เดาค่า) ช่อง v2 (nasalRms, oralRms,
 * airflow, seq, deviceId, fw, deviceMs) บันทึกทันทีที่อุปกรณ์เริ่มส่ง
 */

export const POLL_MS = 5;
/** ~40 s at 50 Hz: a take left running cannot fill the browser storage. */
export const MAX_ROWS_PER_TAKE = 2000;

type Fields = Omit<RawRow, "t">;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const dbValue = (v: unknown): v is number => typeof v === "number" && !Number.isNaN(v) && v !== Infinity;
const text = (v: unknown): string | undefined => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return undefined;
  const s = v.trim().slice(0, 64);
  return s === "" ? undefined : s;
};

/** One sample's fields, read defensively; null when it is not an object at all. */
export function readSample(sample: unknown): Fields | null {
  if (!sample || typeof sample !== "object") return null;
  const o = sample as Record<string, unknown>;
  const out: Fields = {
    nasalPercent: finite(o.nasalPercent) ? o.nasalPercent : null,
    speechDetected: o.speechDetected === true,
  };
  if (dbValue(o.nasalDb)) out.nasalDb = o.nasalDb;
  if (dbValue(o.oralDb)) out.oralDb = o.oralDb;
  if (typeof o.clip === "boolean") out.clip = o.clip;
  if (finite(o.nasalRms)) out.nasalRms = o.nasalRms;
  if (finite(o.oralRms)) out.oralRms = o.oralRms;
  if (finite(o.airflow)) out.airflow = o.airflow;
  if (finite(o.seq) && Number.isInteger(o.seq) && o.seq >= 0) out.seq = o.seq;
  const id = text(o.deviceId);
  if (id !== undefined) out.deviceId = id;
  const fw = text(o.fw);
  if (fw !== undefined) out.fw = fw;
  if (finite(o.deviceMs)) out.deviceMs = o.deviceMs;
  return out;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export class TakeCollector {
  private readonly start: number;
  private readonly cap: number;
  private readonly list: RawRow[] = [];
  private lastRef: unknown = null;
  private lastSeq: number | null = null;
  private missed: number | null = null;
  private id: string | null = null;
  private firmware: string | null = null;

  /** `startMs` on the same clock as SignalSample.t (performance.now()). */
  constructor(startMs: number, cap: number = MAX_ROWS_PER_TAKE) {
    this.start = startMs;
    this.cap = cap;
  }

  /** Offer whatever the source returned; true when it was a new sample and got recorded. */
  offer(sample: unknown, nowMs: number): boolean {
    if (sample === this.lastRef || this.full()) return false;
    this.lastRef = sample;
    const f = readSample(sample);
    if (!f) return false;
    const rawT = (sample as { t?: unknown }).t;
    const at = finite(rawT) ? rawT : nowMs;
    if (at < this.start) return false;
    if (f.seq !== undefined) {
      if (this.lastSeq !== null) {
        if (f.seq === this.lastSeq) return false;
        if (f.seq > this.lastSeq + 1) this.missed = (this.missed ?? 0) + (f.seq - this.lastSeq - 1);
      }
      this.missed ??= 0;
      this.lastSeq = f.seq;
    }
    if (f.deviceId !== undefined) this.id = f.deviceId;
    if (f.fw !== undefined) this.firmware = f.fw;
    this.list.push({ t: round1(at - this.start), ...f });
    return true;
  }

  rows(): RawRow[] {
    return this.list;
  }

  full(): boolean {
    return this.list.length >= this.cap;
  }

  /** Packets missing by seq; null when no sample carried a seq. */
  missedPackets(): number | null {
    return this.missed;
  }

  deviceId(): string | null {
    return this.id;
  }

  fw(): string | null {
    return this.firmware;
  }
}

/** Anything with latest(): the app's SignalSource today. */
export interface LatestSource {
  latest(): unknown;
}

/** Poll `latest()` every `intervalMs` and hand non-empty results on; returns stop(). */
export function pollingFeed(
  source: LatestSource,
  onSample: (sample: unknown, nowMs: number) => void,
  intervalMs: number = POLL_MS,
  now: () => number = () => performance.now(),
): () => void {
  const id = setInterval(() => {
    const s = source.latest();
    if (s) onSample(s, now());
  }, intervalMs);
  return () => clearInterval(id);
}
