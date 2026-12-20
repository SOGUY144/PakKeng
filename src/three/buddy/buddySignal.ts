import { signalSource } from "../../signal/mock";
import type { ConnectionState, SignalSample } from "../../signal/types";
import type { BuddyLive } from "./buddyDrive";

/**
 * ตัวอ่านค่าจากอุปกรณ์ของ “เพื่อนพูดเก่ง” เอง (ไม่แก้ src/signal): อ่าน signalSource().latest() แล้วแปลงเป็น
 * ความดัง 0..1 · nasalance 0..100 (ค่าเทียบกัน) · ลมจมูก 0..1
 * - ความดังรวมพลังงานสองไมค์ แล้ววางช่วง −60 → −10 dBFS เป็น 0 → 1 (ขั้นต่ำ 0.3 ≈ −45 dBFS = quietDb เดิมของระบบ)
 * - อุปกรณ์บอกว่าไม่มีเสียงพูด / ข้อมูลเก่า / หลุด / ไมค์ช่องหนึ่งเงียบสนิท → เงียบ (ภาพไม่ค้าง)
 * - ค่าลมจมูกยังไม่มีในโปรโตคอลปัจจุบัน: อ่านชื่อช่องที่น่าจะใช้ (airflow, nasalAirflow, nasalFlow, airflowPercent)
 *   ถ้าไม่มี hasAirflow = false และหน้าทดลองใช้แถบเลื่อนแทน (บอกผู้ใหญ่ตรง ๆ)
 */
export const SIGNAL_MAP = {
  floorDb: -60,
  fullDb: -10,
  staleMs: 300,
  deadDb: -96,
  /** Loudness used when the device sends only its speech flag. */
  flagLoudness: 0.7,
} as const;

export interface LiveRead {
  live: BuddyLive;
  /** Fresh, connected and both mics alive. */
  fresh: boolean;
  hasAirflow: boolean;
}

const AIR_KEYS = ["airflow", "nasalAirflow", "nasalFlow", "airflowPercent"] as const;

function airflowOf(s: SignalSample): number | null {
  const r = s as unknown as Record<string, unknown>;
  for (const k of AIR_KEYS) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v)) return Math.min(1, Math.max(0, v > 1 ? v / 100 : v));
  }
  return null;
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

/** Pure mapping of one device sample (writes into `into` when given). */
export function liveFromSample(s: SignalSample | null, conn: ConnectionState, now: number, into?: LiveRead): LiveRead {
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
  const air = airflowOf(s);
  o.live.loudness = loud;
  o.live.nasalance = Math.min(100, Math.max(0, s.nasalPercent));
  o.live.airflow = air ?? 0;
  o.fresh = true;
  o.hasAirflow = air !== null;
  return o;
}

/** The app's active source right now (the demo mock or a real device). */
export function readBuddyLive(now: number, into?: LiveRead): LiveRead {
  const src = signalSource();
  return liveFromSample(src.latest(), src.connection(), now, into);
}
