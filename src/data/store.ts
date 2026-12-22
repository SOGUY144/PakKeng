import { useSyncExternalStore } from "react";
import { browserStorage, trySet, type KeyValueStorage } from "./local/kv";
import { alertsTable, attemptsTable, defaultOutbox, monthlyPlansTable } from "./local/tables";
import { problem, type StorageProblem } from "./local/problems";
import { CORE_KEY, LEGACY_KEY_V1, loadCore, SCHEMA_VERSION } from "./migrations/core";
import { DEFAULT_PLAN } from "./plan";
import { validateRegistration, type RegistrationCheck, type RegistrationInput } from "./registration";
import { createSeed } from "./seed";
import type { Calibration, Child, DailyCheckRecord, DemoDB, Plan, RewardState, Session } from "./schema";
import type { DataSource } from "./sources";
import { SYNC_SOURCES } from "./sync/types";

export { migrate } from "./migrations/core";
export { LEGACY_KEY_V1, SCHEMA_VERSION };

/**
 * Demo data in localStorage (no personal data: child codes only, no audio).
 * Seeded once — a refresh never re-seeds. Other tabs stay in sync via the `storage` event.
 * Schema v2 lives under its own key; v1 data ("nasal-trainer-demo:v1") is migrated on first load and left in place.
 * Unreadable or unavailable storage never crashes the app and never wipes data: see migrations/core.ts.
 */
export const STORAGE_KEY = CORE_KEY;

type Listener = () => void;
const listeners = new Set<Listener>();
let db: DemoDB | null = null;
let storage: KeyValueStorage | null | undefined;
/** False: this page must not write the core key (see loadCore). */
let writable = true;
let currentProblem: StorageProblem | null = null;
let persisted = true;

function kv(): KeyValueStorage | null {
  if (storage === undefined) storage = browserStorage();
  return storage;
}

function persist(next: DemoDB): void {
  if (!writable) {
    persisted = false;
    return;
  }
  if (trySet(kv(), STORAGE_KEY, JSON.stringify(next))) {
    persisted = true;
    if (currentProblem?.kind === "write-failed") currentProblem = null;
  } else {
    // Private mode / quota / blocked: keep working in memory, and say so where a save is reported.
    persisted = false;
    currentProblem = kv() ? problem.writeFailed(STORAGE_KEY) : problem.unavailable(STORAGE_KEY);
  }
}

/** False when the last save did not reach the browser's storage: rounds then live only while this page stays open. */
export function storagePersisted(): boolean {
  getDB();
  return persisted;
}

export interface StorageStatus {
  key: string;
  /** The last save reached the browser's storage. */
  persisted: boolean;
  /** This page writes to storage (false: newer data, unreadable data that could not be backed up, or no storage). */
  writable: boolean;
  /** What went wrong, in Thai, for a banner; null = all fine. */
  problem: StorageProblem | null;
}

/** The honest state of local storage for a banner (data only — no UI here). */
export function storageStatus(): StorageStatus {
  getDB();
  return { key: STORAGE_KEY, persisted, writable, problem: currentProblem };
}

function emit(): void {
  for (const l of listeners) l();
}

export function getDB(): DemoDB {
  if (!db) {
    const r = loadCore(kv(), new Date());
    db = r.db;
    writable = r.writable;
    currentProblem = r.problem;
    persisted = r.writable && r.problem?.kind !== "write-failed" && r.problem?.kind !== "unavailable";
  }
  return db;
}

function commit(mutate: (cur: DemoDB) => DemoDB): void {
  const next = mutate(getDB());
  db = next;
  persist(next);
  emit();
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    // another tab wrote: read it again, never write from here
    const r = loadCore(kv(), new Date(), false);
    db = r.db;
    writable = r.writable;
    currentProblem = r.problem;
    emit();
  });
}

export function useDB(): DemoDB {
  return useSyncExternalStore(subscribe, getDB, getDB);
}

export function findChild(d: DemoDB, id: string): Child {
  return d.children.find((c) => c.id === id) ?? d.children[0];
}

export function useActiveChild(): Child {
  const d = useDB();
  return findChild(d, d.activeChildId);
}

// ---------- actions ----------

export function setActiveChild(id: string): void {
  commit((d) => (d.children.some((c) => c.id === id) ? { ...d, activeChildId: id } : d));
}

export function savePlan(childId: string, plan: Omit<Plan, "updatedAt">): Plan {
  const saved: Plan = { ...plan, updatedAt: new Date().toISOString() };
  commit((d) => ({
    ...d,
    children: d.children.map((c) => (c.id === childId ? { ...c, plan: saved } : c)),
  }));
  return saved;
}

/**
 * Saving the same round again (same id) changes nothing — rewards are counted from sessions, so they cannot double.
 * A new real-device round is also queued for sync (written here first; see sync/).
 */
export function addSession(s: Session): void {
  const isNew = !getDB().sessions.some((x) => x.id === s.id);
  commit((d) => (d.sessions.some((x) => x.id === s.id) ? d : { ...d, sessions: [...d.sessions, s] }));
  if (isNew && SYNC_SOURCES.includes(s.source)) defaultOutbox().enqueue("session", s.id);
}

/** Remove the per-try records and alerts of one source (the rounds themselves are removed by the caller). */
function clearTables(source: DataSource): void {
  attemptsTable().removeWhere((a) => a.source === source);
  alertsTable().removeWhere((a) => a.source === source);
}

/** Change one child's rewards (picks only; progress is computed from sessions). */
export function updateRewards(childId: string, f: (r: RewardState | undefined) => RewardState): void {
  commit((d) => (d.children.some((c) => c.id === childId) ? { ...d, rewards: { ...d.rewards, [childId]: f(d.rewards?.[childId]) } } : d));
}

/**
 * Register a new child (no form yet): the code becomes the child's id, the nickname stays a placeholder, the plan
 * starts from the default. Nothing is saved unless the registration is valid; the check is returned either way.
 */
export function registerChild(input: RegistrationInput, now: Date = new Date()): RegistrationCheck {
  const d = getDB();
  const r = validateRegistration(input, { now, existingCodes: d.children.map((c) => c.id) });
  const reg = r.value;
  if (!r.ok || !reg) return r;
  const child: Child = {
    id: reg.code,
    nickname: "[ชื่อเล่น]",
    sampleStars: 0,
    plan: { ...DEFAULT_PLAN, games: { ...DEFAULT_PLAN.games }, updatedAt: now.toISOString() },
    registration: reg,
  };
  commit((cur) => ({ ...cur, children: [...cur.children, child] }));
  defaultOutbox().enqueue("child", child.id);
  return r;
}

/** Update a child's registration. The code cannot change (every record refers to it). */
export function updateRegistration(childId: string, input: RegistrationInput, now: Date = new Date()): RegistrationCheck {
  const d = getDB();
  const child = d.children.find((c) => c.id === childId);
  if (!child) return { ok: false, errors: { code: "ไม่พบเด็กรหัสนี้" }, warnings: [] };
  if (String(input?.code ?? "").trim() !== childId) return { ok: false, errors: { code: "เปลี่ยนรหัสเด็กไม่ได้ (ข้อมูลทุกอย่างอ้างถึงรหัสนี้)" }, warnings: [] };
  const r = validateRegistration(input, { now, existingCodes: d.children.filter((c) => c.id !== childId).map((c) => c.id), current: child.registration });
  const reg = r.value;
  if (!r.ok || !reg) return r;
  commit((cur) => ({ ...cur, children: cur.children.map((c) => (c.id === childId ? { ...c, registration: reg } : c)) }));
  defaultOutbox().enqueue("child", childId);
  return r;
}

export function saveCalibration(childId: string, cal: Calibration): void {
  commit((d) => ({ ...d, calibrations: { ...d.calibrations, [childId]: cal } }));
}

const isDeviceReady = (r: DailyCheckRecord | undefined): r is DailyCheckRecord => r?.outcome === "ok";

/** Keep the latest check of this child on its source; a ready one also ticks today's mic step (see Calibration). */
export function saveDailyCheck(childId: string, r: DailyCheckRecord): void {
  commit((d) => {
    const next = { ...d, dailyChecks: { ...d.dailyChecks, [childId]: { ...d.dailyChecks?.[childId], [r.source]: r } } };
    if (r.outcome !== "ok") return next;
    const old = d.calibrations[childId];
    const kept = old?.aaNasal !== undefined || old?.maNasal !== undefined ? { aaNasal: old.aaNasal, maNasal: old.maNasal, valuesAt: old.valuesAt ?? old.at } : {};
    return { ...next, calibrations: { ...d.calibrations, [childId]: { at: r.at, simulated: r.source === "demo", ...kept } } };
  });
}

/** ลบเฉพาะข้อมูลตัวอย่าง (ประวัติ seed และดาวตัวอย่าง) — คงแผนและรอบที่เล่นในเดโมไว้ */
export function clearSampleData(): void {
  clearTables("sample");
  commit((d) => ({
    ...d,
    sessions: d.sessions.filter((s) => s.source !== "sample"),
    children: d.children.map((c) => ({ ...c, sampleStars: 0 })),
  }));
}

/** Without the demo's calibrations; where a demo check had replaced a device's, the device's comes back. */
function deviceCalibrations(d: DemoDB): DemoDB["calibrations"] {
  const out: DemoDB["calibrations"] = {};
  for (const [id, c] of Object.entries(d.calibrations)) {
    const device = d.dailyChecks?.[id]?.device;
    if (!c.simulated) out[id] = c;
    else if (isDeviceReady(device)) out[id] = { at: device.at, simulated: false };
  }
  return out;
}

/** ลบรอบที่เล่นในเดโม ผลเช็กเครื่องจำลอง และค่าปรับเครื่องจำลอง (ของเครื่องจริงอยู่ครบ) */
export function clearDemoPlays(): void {
  clearTables("demo");
  commit((d) => ({
    ...d,
    sessions: d.sessions.filter((s) => s.source !== "demo"),
    calibrations: deviceCalibrations(d),
    dailyChecks: d.dailyChecks ? Object.fromEntries(Object.entries(d.dailyChecks).flatMap(([id, c]) => (c.device ? [[id, { device: c.device }]] : []))) : undefined,
    // the demo rewards those rounds grew go with them (device practice and the picked character/clothes stay)
    rewards: d.rewards
      ? Object.fromEntries(Object.entries(d.rewards).map(([id, r]) => [id, { ...r, ledgers: { device: r.ledgers.device } }]))
      : undefined,
  }));
}

/** คืนค่าทั้งหมดเป็นข้อมูลตัวอย่างเริ่มต้น (รวมรางวัลที่เลือกไว้) */
export function resetAllDemoData(): void {
  // everything goes back to the sample start, the per-try tables and the sync queue included
  attemptsTable().removeWhere(() => true);
  alertsTable().removeWhere(() => true);
  monthlyPlansTable().removeWhere(() => true);
  defaultOutbox().forget(() => true);
  commit(() => createSeed(new Date()));
}
