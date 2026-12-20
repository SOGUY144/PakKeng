import type { AirflowUnit, DeviceReading } from "./types";

/**
 * รูปแบบข้อความจากอุปกรณ์ (docs/DEVICE_PROTOCOL.md) — ใช้ร่วมกันได้ทุกช่องทาง (WebSocket ตอนนี้, BLE ภายหลัง)
 * v1: nasalPercent + speechDetected (+ nasalDb/oralDb/clip) · v2: เพิ่ม nasalRms/oralRms, airflow, seq, deviceId, fw, deviceMs
 * ทุกช่องของ v2 ไม่บังคับ ค่าที่ผิดรูปแบบถูกทิ้งไปเฉย ๆ (ไม่เดาค่าแทน)
 */

const MAX_U32 = 0xffffffff;
/** Longest deviceId / fw string kept (anything longer is not a label the device meant to send). */
const MAX_LABEL = 64;

/**
 * Nasalance from the two band amplitudes — the same formula as firmware nasal_dsp.h (Analyzer::finish):
 * 100 · A_nasal / (A_nasal + A_oral) on RMS amplitudes, not energies. Both silent → 0, as the firmware does.
 */
export function nasalanceFromRms(nasalRms: number, oralRms: number): number {
  const sum = nasalRms + oralRms;
  if (!(sum > 0)) return 0;
  const pct = (100 * nasalRms) / sum;
  return Number.isFinite(pct) ? pct : 0;
}

/**
 * Packets missing between two sequence numbers (uint32, wraps to 0). A repeat or a jump backwards — the device
 * restarted and counts from 0 again — is not loss.
 */
export function seqGap(prev: number, next: number): number {
  const delta = (next - prev) >>> 0;
  if (delta === 0 || delta > 0x7fffffff) return 0;
  return delta - 1;
}

/** dB fields: a number, or null/"-inf" for digital silence (dead channel). Anything else = field absent. */
function parseDb(v: unknown): number | undefined {
  if (v === null || v === "-inf" || v === "-Infinity") return -Infinity;
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function withQuality(base: DeviceReading, nasalDb: unknown, oralDb: unknown, clip: unknown): DeviceReading {
  const n = parseDb(nasalDb);
  const o = parseDb(oralDb);
  const out: DeviceReading = { ...base };
  // Level fields only count as a pair: one channel alone cannot tell a dead mic from a quiet room.
  if (n !== undefined && o !== undefined) {
    out.nasalDb = n;
    out.oralDb = o;
  }
  if (clip === true || clip === 1 || clip === "1") out.clip = true;
  else if (clip === false || clip === 0 || clip === "0") out.clip = false;
  return out;
}

const nonNegative = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const uint32 = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_U32 ? v : undefined);
function label(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s.length > 0 && s.length <= MAX_LABEL ? s : undefined;
}
const airflowUnit = (v: unknown): AirflowUnit | undefined => (v === "raw" || v === "ml/s" ? v : undefined);

/** Adds the v2 fields that are present and well-formed. */
function withV2(base: DeviceReading, obj: Record<string, unknown>, rms: { n: number; o: number } | null): DeviceReading {
  const out: DeviceReading = { ...base };
  if (rms) {
    out.nasalRms = rms.n;
    out.oralRms = rms.o;
  }
  const airflow = nonNegative(obj.airflow);
  if (airflow !== undefined) out.airflow = airflow;
  const unit = airflowUnit(obj.airflowUnit);
  if (unit !== undefined) out.airflowUnit = unit;
  const seq = uint32(obj.seq);
  if (seq !== undefined) out.seq = seq;
  const deviceId = label(obj.deviceId);
  if (deviceId !== undefined) out.deviceId = deviceId;
  const fw = label(obj.fw);
  if (fw !== undefined) out.fw = fw;
  const deviceMs = uint32(obj.deviceMs);
  if (deviceMs !== undefined) out.deviceMs = deviceMs;
  return out;
}

function parseJson(text: string): DeviceReading | null {
  let obj: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const s = obj.speechDetected;
  if (typeof s !== "boolean") return null;
  const n = nonNegative(obj.nasalRms);
  const o = nonNegative(obj.oralRms);
  // The band amplitudes only count as a pair, like the dB levels.
  const rms = n !== undefined && o !== undefined ? { n, o } : null;
  const devicePct = obj.nasalPercent === undefined ? NaN : Number(obj.nasalPercent);
  let nasalPercent: number;
  if (rms && rms.n + rms.o > 0) nasalPercent = nasalanceFromRms(rms.n, rms.o);
  else if (Number.isFinite(devicePct)) nasalPercent = devicePct;
  else if (rms) nasalPercent = 0; // both bands silent and no device value: the firmware formula's own answer
  else return null;
  return withV2(withQuality({ nasalPercent, speechDetected: s }, obj.nasalDb, obj.oralDb, obj.clip), obj, rms);
}

/**
 * แปลงข้อความหนึ่งข้อความจาก ESP32 เป็นค่าหนึ่งชุด (รายละเอียด docs/DEVICE_PROTOCOL.md)
 *   {"nasalPercent": 28.5, "speechDetected": true, "nasalDb": -31.2, "oralDb": -24.0, "clip": false}
 *   v2 เพิ่ม: "nasalRms", "oralRms", "airflow", "airflowUnit", "seq", "deviceId", "fw", "deviceMs" (ไม่บังคับทุกช่อง)
 *   หรือ CSV "28.5,1" / "28.5,1,-31.2,-24.0,0"  (ช่องระดับเสียงและ clip ไม่บังคับ · CSV คงเป็น v1 ไม่มีช่อง v2)
 */
export function parseReading(raw: string): DeviceReading | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.startsWith("{")) return parseJson(text);
  const [a, b, c, d, e] = text.split(",").map((x) => x.trim());
  const n = Number(a);
  if (!Number.isFinite(n) || (b !== "0" && b !== "1")) return null;
  return withQuality({ nasalPercent: n, speechDetected: b === "1" }, c, d, e);
}
