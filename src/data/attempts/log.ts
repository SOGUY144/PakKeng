import type { Collection } from "../local/collection";
import { isDataSource, ofSource, type DataSource } from "../sources";
import { mondayOf } from "../weeks";
import { CUE_SCHEDULES, SIGNAL_ISSUES, type AppendResult, type AttemptRecord, type NewAttempt, type ParentRating } from "./types";

/** Deterministic id of a try: the same child, source, start time, item and try number is the same try. */
export function attemptId(a: { childId: string; source: DataSource; startedAt: string; itemId: string; attemptNo: number }): string {
  const ms = Date.parse(a.startedAt);
  return `at-${a.source}-${a.childId}-${(Number.isFinite(ms) ? ms : 0).toString(36)}-${a.itemId}-${a.attemptNo}`;
}

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Check and normalise one try. Errors refuse the record (nothing is written); warnings are returned with it.
 * Missing airflow stays missing (never 0); an audio reference without recorded consent is not kept.
 */
export function normalizeAttempt(input: NewAttempt, now: Date, audioAllowed: (childId: string) => boolean): { ok: true; record: AttemptRecord; warnings: string[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const i = (input ?? {}) as Partial<NewAttempt>;

  if (typeof i.childId !== "string" || i.childId.trim() === "") errors.push("childId is required");
  let source: DataSource | null = null;
  if (i.device) {
    if (i.device.kind !== "demo" && i.device.kind !== "device") errors.push("device.kind must be demo or device");
    else source = i.device.kind;
    if (typeof i.device.deviceId !== "string" || i.device.deviceId.trim() === "") errors.push("device.deviceId is required");
    if (i.source !== undefined && i.source !== source) errors.push(`source ${String(i.source)} does not match device.kind ${String(i.device.kind)}`);
  } else if (i.source === "sample") {
    source = "sample";
  } else {
    errors.push("device info is required for demo and device tries");
  }
  if (i.source !== undefined && !isDataSource(i.source)) errors.push("unknown source");
  if (typeof i.itemId !== "string" || i.itemId === "") errors.push("itemId is required");
  if (typeof i.word !== "string" || i.word === "") errors.push("word is required");
  if (!Number.isInteger(i.attemptNo) || (i.attemptNo as number) < 1) errors.push("attemptNo must be a whole number ≥ 1");
  const t0 = Date.parse(String(i.startedAt));
  const t1 = Date.parse(String(i.endedAt));
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) errors.push("startedAt and endedAt must be ISO times");
  else if (t1 < t0) errors.push("endedAt is before startedAt");
  if (i.nasalance !== null && !(finite(i.nasalance) && i.nasalance >= 0 && i.nasalance <= 100)) errors.push("nasalance must be 0–100 or null");
  for (const k of ["nasalDb", "oralDb"] as const) {
    const v = i[k];
    if (v !== undefined && v !== null && !(finite(v) && v <= 0)) errors.push(`${k} must be dBFS (≤ 0) or null`);
  }
  if (i.airflow !== undefined && i.airflow !== null && !(finite(i.airflow) && i.airflow >= 0)) errors.push("airflow must be a number ≥ 0, or left out when there is no sensor");
  if (i.seq !== undefined && i.seq !== null) {
    const { first, last } = i.seq;
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first) errors.push("seq must be whole numbers with first ≤ last");
  }
  if (typeof i.cueShown !== "boolean") errors.push("cueShown is required");
  if (i.cueSchedule !== undefined && i.cueSchedule !== null && !CUE_SCHEDULES.includes(i.cueSchedule)) errors.push("unknown cueSchedule");
  if (i.parentRating !== undefined && i.parentRating !== null && i.parentRating !== "same" && i.parentRating !== "different") errors.push("parentRating must be same, different or null");
  const p = i.pass;
  if (!p || typeof p.usable !== "boolean" || typeof p.passed !== "boolean" || !(p.withinThreshold === null || typeof p.withinThreshold === "boolean")) errors.push("pass flags are required");
  else if (p.passed && !p.usable) errors.push("a try whose signal was not usable cannot pass");
  if (i.issue !== undefined && i.issue !== null && !SIGNAL_ISSUES.includes(i.issue)) errors.push("unknown issue");
  if (i.dailyCheck !== undefined && i.dailyCheck !== null && !["pass", "fail", "not-run"].includes(i.dailyCheck)) errors.push("unknown dailyCheck");
  if (i.id !== undefined && (typeof i.id !== "string" || i.id === "" || i.id.length > 200)) errors.push("id must be a non-empty string");
  if (errors.length > 0 || source === null) return { ok: false, errors };

  const n = i as NewAttempt;
  let audioRef = typeof n.audioRef === "string" && n.audioRef !== "" ? n.audioRef : null;
  if (audioRef !== null && !audioAllowed(n.childId)) {
    audioRef = null;
    warnings.push("ไม่ได้เก็บการอ้างอิงเสียง: ยังไม่มีใบยินยอมของผู้ปกครองสำหรับเด็กคนนี้");
  }
  const record: AttemptRecord = {
    id: n.id ?? attemptId({ childId: n.childId, source, startedAt: n.startedAt, itemId: n.itemId, attemptNo: n.attemptNo }),
    childId: n.childId,
    source,
    deviceId: n.device?.deviceId ?? null,
    fw: n.device?.fw ?? null,
    sessionId: n.sessionId ?? null,
    lessonId: n.lessonId ?? null,
    stepId: n.stepId ?? null,
    itemId: n.itemId,
    word: n.word,
    attemptNo: n.attemptNo,
    startedAt: new Date(t0).toISOString(),
    endedAt: new Date(t1).toISOString(),
    recordedAt: now.toISOString(),
    nasalance: n.nasalance,
    nasalDb: n.nasalDb ?? null,
    oralDb: n.oralDb ?? null,
    seq: n.seq ?? null,
    cueShown: n.cueShown,
    cueSchedule: n.cueSchedule ?? null,
    parentRating: n.parentRating ?? null,
    ratedAt: n.parentRating ? now.toISOString() : null,
    pass: { usable: n.pass.usable, withinThreshold: n.pass.withinThreshold, passed: n.pass.passed },
    issue: n.issue ?? null,
    probe: n.probe ?? false,
    dailyCheck: n.dailyCheck ?? null,
    audioRef,
  };
  // only a real reading is kept; "no sensor" leaves the field out entirely
  if (finite(n.airflow)) record.airflow = n.airflow;
  return { ok: true, record, warnings };
}

export interface AttemptQuery {
  childId?: string;
  source?: DataSource;
  itemId?: string;
  sessionId?: string;
  /** Inclusive lower / exclusive upper bound on startedAt. */
  from?: Date;
  to?: Date;
  /** Any time in the week wanted (Monday 00:00 to next Monday 00:00, local time). */
  weekOf?: Date;
  probe?: boolean;
}

export function queryAttempts(all: readonly AttemptRecord[], q: AttemptQuery = {}): AttemptRecord[] {
  let from = q.from?.getTime() ?? -Infinity;
  let to = q.to?.getTime() ?? Infinity;
  if (q.weekOf) {
    const mon = mondayOf(q.weekOf);
    const next = new Date(mon);
    next.setDate(next.getDate() + 7);
    from = Math.max(from, mon.getTime());
    to = Math.min(to, next.getTime());
  }
  const scoped = q.source ? ofSource(all, q.source) : all.slice();
  return scoped
    .filter((a) => {
      if (q.childId !== undefined && a.childId !== q.childId) return false;
      if (q.itemId !== undefined && a.itemId !== q.itemId) return false;
      if (q.sessionId !== undefined && a.sessionId !== q.sessionId) return false;
      if (q.probe !== undefined && a.probe !== q.probe) return false;
      const t = Date.parse(a.startedAt);
      return t >= from && t < to;
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.attemptNo - b.attemptNo);
}

export interface AttemptLog {
  append(input: NewAttempt): AppendResult;
  rate(id: string, rating: ParentRating | null): AttemptRecord | undefined;
  list(q?: AttemptQuery): AttemptRecord[];
  get(id: string): AttemptRecord | undefined;
}

/**
 * The attempt log on one table. `onWrite` runs after a record is added or changed (the default log queues device
 * records for sync there); a duplicate changes nothing and triggers nothing.
 */
export function createAttemptLog(deps: { table: Collection<AttemptRecord>; audioAllowed: (childId: string) => boolean; now?: () => Date; onWrite?: (r: AttemptRecord) => void }): AttemptLog {
  const now = deps.now ?? (() => new Date());
  return {
    append(input) {
      const n = normalizeAttempt(input, now(), deps.audioAllowed);
      if (!n.ok) return n;
      const existing = deps.table.get(n.record.id);
      if (existing) return { ok: true, status: "duplicate", record: existing, warnings: n.warnings };
      deps.table.insert(n.record);
      deps.onWrite?.(n.record);
      return { ok: true, status: "added", record: n.record, warnings: n.warnings };
    },
    rate(id, rating) {
      if (rating !== null && rating !== "same" && rating !== "different") return undefined;
      const cur = deps.table.get(id);
      if (!cur || cur.parentRating === rating) return cur;
      const next = deps.table.update(id, (r) => ({ ...r, parentRating: rating, ratedAt: rating ? now().toISOString() : null }));
      if (next) deps.onWrite?.(next);
      return next;
    },
    list: (q) => queryAttempts(deps.table.all(), q),
    get: (id) => deps.table.get(id),
  };
}
