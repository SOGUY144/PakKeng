import { clampConfig } from "./protocol";
import type { LabSession, LabTake, SourceKind } from "./types";

/**
 * ที่เก็บของเครื่องมือทดสอบ: localStorage คีย์ของตัวเอง แยกจากข้อมูลเด็ก ("nasal-trainer-demo:*") เด็ดขาด
 * เก็บแค่รหัสผู้ทดสอบกับตัวเลขจากอุปกรณ์ ไม่มีชื่อ ไม่มีเสียง
 */
export const LAB_STORAGE_KEY = "pakkeng-lab:v1";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const DB_KEYS = new Set(["nasalDb", "oralDb"]);

/** JSON cannot hold -Infinity (dead channel): it is written as "-inf" in the dB fields. */
export function serializeSession(s: LabSession): string {
  return JSON.stringify(s, (key, v) => (DB_KEYS.has(key) && v === -Infinity ? "-inf" : v));
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const textOrNull = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function isTake(x: unknown): x is LabTake {
  if (!isObj(x)) return false;
  return (
    typeof x.id === "string" &&
    isNum(x.fitting) &&
    isNum(x.step) &&
    typeof x.sentenceId === "string" &&
    (x.sentenceType === "oral" || x.sentenceType === "nasal") &&
    isNum(x.attempt) &&
    (x.source === "demo" || x.source === "device") &&
    typeof x.superseded === "boolean" &&
    Array.isArray(x.rows) &&
    x.rows.every((r) => isObj(r) && isNum(r.t))
  );
}

export function parseSession(raw: string | null): LabSession | null {
  if (!raw) return null;
  let x: unknown;
  try {
    x = JSON.parse(raw, (key, v) => (DB_KEYS.has(key) && v === "-inf" ? -Infinity : v));
  } catch {
    return null;
  }
  if (!isObj(x) || x.version !== 1) return null;
  if (typeof x.id !== "string" || typeof x.createdAt !== "string" || typeof x.testerCode !== "string") return null;
  if (!isObj(x.config) || !isObj(x.config.criteria) || !Array.isArray(x.takes) || !x.takes.every(isTake)) return null;
  const cursor = x.cursor === null ? null : isObj(x.cursor) && isNum(x.cursor.fitting) && isNum(x.cursor.step) ? { fitting: x.cursor.fitting, step: x.cursor.step } : undefined;
  if (cursor === undefined || !isNum(x.fitted)) return null;
  const s = x as unknown as LabSession;
  const t = x.target;
  const target = isObj(t) && (t.source === "demo" || t.source === "device") ? { source: t.source as SourceKind, deviceId: textOrNull(t.deviceId), fw: textOrNull(t.fw) } : null;
  return { ...s, cursor, config: clampConfig(s.config), baffle: textOrNull(x.baffle), target, refit: isNum(x.refit) ? x.refit : null };
}

export function loadSession(kv: KeyValueStore | null): LabSession | null {
  if (!kv) return null;
  try {
    return parseSession(kv.getItem(LAB_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** False when it could not be written (no storage, or storage full): the data is then only in memory. */
export function saveSession(kv: KeyValueStore | null, s: LabSession): boolean {
  if (!kv) return false;
  try {
    kv.setItem(LAB_STORAGE_KEY, serializeSession(s));
    return true;
  } catch {
    return false;
  }
}

export function clearSession(kv: KeyValueStore | null): void {
  if (!kv) return;
  try {
    kv.removeItem(LAB_STORAGE_KEY);
  } catch {
    // nothing stored, or storage unavailable
  }
}

/** The browser's localStorage, or null where it is blocked. */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
