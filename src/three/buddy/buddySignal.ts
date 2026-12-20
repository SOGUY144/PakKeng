import { signalSource } from "../../signal/mock";
import type { ConnectionState, SignalSample } from "../../signal/types";
import type { BuddyLive } from "./buddyDrive";

/**
 * ตัวอ่านค่าจากอุปกรณ์ของ “เพื่อนพูดเก่ง” เอง (ไม่แก้ src/signal) แปลงเป็น ความดัง 0..1 · nasalance 0..100 (ค่าเทียบกัน) · ลมจมูก 0..1
 * - ความดังรวมพลังงานสองไมค์ แล้ววางช่วง −60 → −10 dBFS เป็น 0 → 1 (ขั้นต่ำ 0.3 ≈ −45 dBFS = quietDb เดิมของระบบ)
 * - อุปกรณ์บอกว่าไม่มีเสียงพูด / ข้อมูลเก่า / หลุด / ไมค์ช่องหนึ่งเงียบสนิท → เงียบ (ภาพไม่ค้าง)
 * - ลมจมูก: ช่อง `airflow` + `airflowUnit` ของ protocol v2 เท่านั้น (ไม่มีช่อง ≠ ลมเป็นศูนย์ → hasAirflow = false
 *   แล้วหน้าทดลองใช้แถบเลื่อนแทน) · หน่วยที่เครื่องแจ้งครั้งเดียวใช้ต่อจนหลุดการเชื่อมต่อ
 * - ถ้า source มี samplesSince (ทุก packet ส่งครั้งเดียว) ใช้ค่าลมสูงสุดของทุก packet ตั้งแต่เฟรมก่อน จึงไม่พลาดลมพุ่งสั้น ๆ
 */
export const SIGNAL_MAP = {
  floorDb: -60,
  fullDb: -10,
  staleMs: 300,
  deadDb: -96,
  /** Loudness used when the device sends only its speech flag. */
  flagLoudness: 0.7,
  /** airflow "raw": the demo source sends 0–100; a real sensor needs its own calibration (open question). */
  airFullRaw: 100,
  /** airflow "ml/s" that fills the picture (clearly audible nasal emission). */
  airFullMlS: 150,
} as const;

export type AirUnit = "raw" | "ml/s";

/**
 * Protocol v2 airflow fields (src/signal/types.ts from agent #1's 13b0b2c), declared here as well so this adapter
 * compiles against the older types too. Identical to theirs once both are merged.
 */
export interface AirSample extends SignalSample {
  airflow?: number;
  airflowUnit?: AirUnit;
}

/** What the reader needs from a signal source; `samplesSince` (every packet once) is used when the source has it. */
export interface BatchSource {
  latest(): AirSample | null;
  connection(): ConnectionState;
  samplesSince?(cursor: number): { samples: readonly AirSample[]; next: number };
}

export interface LiveRead {
  live: BuddyLive;
  /** Fresh, connected and both mics alive. */
  fresh: boolean;
  hasAirflow: boolean;
}

/** 0..1 airflow from one packet, or null when the packet has no usable `airflow` (missing, negative, not a number). */
export function airflowLevel(v: number | undefined, unit: AirUnit): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return Math.min(1, v / (unit === "ml/s" ? SIGNAL_MAP.airFullMlS : SIGNAL_MAP.airFullRaw));
}

export function emptyLiveRead(): LiveRead {
  return { live: { loudness: 0, nasalance: 0, airflow: 0 }, fresh: false, hasAirflow: false };
}

function silent(o: LiveRead): LiveRead {
  o.live.loudness = 0;
  o.live.nasalance = 0;
  o.live.airflow = 0;
  o.fresh = false;
  o.hasAirflow = false;
  return o;
}

/** Pure mapping of one device sample (writes into `into` when given). `unit` = the unit announced earlier on this link. */
export function liveFromSample(s: AirSample | null, conn: ConnectionState, now: number, into?: LiveRead, unit: AirUnit = "raw"): LiveRead {
  const o = into ?? emptyLiveRead();
  if (conn !== "connected" || !s || now - s.t > SIGNAL_MAP.staleMs || !Number.isFinite(s.nasalPercent)) return silent(o);
  const hasLevels = typeof s.nasalDb === "number" && typeof s.oralDb === "number";
  if (hasLevels && (!((s.nasalDb as number) > SIGNAL_MAP.deadDb) || !((s.oralDb as number) > SIGNAL_MAP.deadDb))) return silent(o);
  let loud = 0;
  if (s.speechDetected) {
    if (hasLevels) {
      const power = 10 ** ((s.nasalDb as number) / 10) + 10 ** ((s.oralDb as number) / 10);
      const db = 10 * Math.log10(power);
      loud = Math.min(1, Math.max(0, (db - SIGNAL_MAP.floorDb) / (SIGNAL_MAP.fullDb - SIGNAL_MAP.floorDb)));
    } else {
      loud = SIGNAL_MAP.flagLoudness;
    }
  }
  const air = airflowLevel(s.airflow, s.airflowUnit ?? unit);
  o.live.loudness = loud;
  o.live.nasalance = Math.min(100, Math.max(0, s.nasalPercent));
  o.live.airflow = air ?? 0;
  o.fresh = true;
  o.hasAirflow = air !== null;
  return o;
}

/** The app's active source right now (the demo mock or a real device). */
function appSource(): BatchSource {
  return signalSource();
}

/**
 * Per-controller reader: remembers the link's airflow unit and the packet cursor. No allocation per frame
 * (the batch array belongs to the source).
 */
export class BuddySignalReader {
  private cursor = Infinity;
  private unit: AirUnit = "raw";
  private readonly src: () => BatchSource;

  constructor(src?: BatchSource) {
    this.src = src ? () => src : appSource;
  }

  read(now: number, into: LiveRead = emptyLiveRead()): LiveRead {
    const src = this.src();
    const conn = src.connection();
    if (conn !== "connected") {
      this.unit = "raw";
      this.cursor = Infinity;
      return silent(into);
    }
    let peak: number | null = null;
    if (src.samplesSince) {
      const batch = src.samplesSince(this.cursor);
      this.cursor = batch.next;
      for (const p of batch.samples) {
        if (p.airflowUnit) this.unit = p.airflowUnit;
        if (now - p.t > SIGNAL_MAP.staleMs) continue;
        const a = airflowLevel(p.airflow, this.unit);
        if (a !== null && (peak === null || a > peak)) peak = a;
      }
    }
    const latest = src.latest();
    if (latest?.airflowUnit) this.unit = latest.airflowUnit;
    liveFromSample(latest, conn, now, into, this.unit);
    if (into.fresh && peak !== null) {
      into.live.airflow = Math.max(into.hasAirflow ? into.live.airflow : 0, peak);
      into.hasAirflow = true;
    }
    return into;
  }
}
