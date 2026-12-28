import type { Collection } from "../local/collection";
import { alertsTable, defaultOutbox } from "../local/tables";
import { ofSource, type DataSource } from "../sources";
import { SYNC_SOURCES } from "../sync/types";
import { localDay } from "../weeks";
import type { AlertKind, AlertRecord, CheckFailure } from "./types";

export * from "./types";

export interface StepBackInput {
  childId: string;
  source: DataSource;
  at: string;
  deviceId?: string | null;
  fromStep: string;
  /** null = there was no easier step to go to. */
  toStep: string | null;
  itemId?: string | null;
  toItemId?: string | null;
  /** The words as shown, for the message (the ids are kept either way). */
  word?: string;
  toWord?: string;
  consecutiveFails: number;
  sessionId?: string | null;
  /** Stable id of the event from the lesson flow; otherwise derived from child, time and item. */
  eventId?: string;
}

export interface DailyCheckInput {
  childId: string;
  source: DataSource;
  at: string;
  deviceId?: string | null;
  reason: CheckFailure;
  humNasalance?: number | null;
  papaNasalance?: number | null;
}

export type RaiseResult = { ok: true; status: "added" | "duplicate"; alert: AlertRecord } | { ok: false; error: string };

export interface AlertQuery {
  childId?: string;
  source?: DataSource;
  kinds?: AlertKind[];
  /** Inclusive / exclusive bounds on `at`. */
  from?: Date;
  to?: Date;
  unacknowledgedOnly?: boolean;
}

const REASON_TEXT: Record<CheckFailure, string> = {
  "not-separated": "ค่า “มมม” กับ “ปาปา” ไม่แยกกันอย่างที่ควร (ลองใส่เครื่องใหม่ หรือวันนี้คัดจมูก)",
  "no-signal": "ไม่ได้รับสัญญาณจากเครื่อง",
  "too-quiet": "เสียงเบาเกินไปจนใช้ค่าไม่ได้",
  other: "เช็กไม่ผ่าน",
};

/** One line for the therapist: what was counted and what the lesson did next. Never the child's failure or a diagnosis. */
function stepBackMessage(i: StepBackInput): string {
  const named = i.word ?? i.itemId;
  const what = `${named ? `คำ “${named}” (ขั้น${i.fromStep})` : `ขั้น${i.fromStep}`}: ค่ายังไม่อยู่ในเกณฑ์ หรือผู้ใหญ่ฟังแล้วยังไม่เหมือนตัวอย่าง ${i.consecutiveFails} ครั้งติดกัน`;
  if (i.toStep === null) return `${what} · ไม่มีคำที่ง่ายกว่านี้ในคลังคำ บทเรียนจึงให้ฝึกคำเดิมต่อ`;
  return `${what} · บทเรียนพาไปฝึก${i.toWord ? ` “${i.toWord}”` : ""} (ขั้น${i.toStep}) ก่อน`;
}

const fmt = (v: number | null | undefined) => (typeof v === "number" ? `${Math.round(v)}%` : "—");

export function createAlertLog(deps: { table: Collection<AlertRecord>; onWrite?: (a: AlertRecord) => void; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  const insert = (a: AlertRecord): RaiseResult => {
    const existing = deps.table.get(a.id);
    if (existing) return { ok: true, status: "duplicate", alert: existing };
    deps.table.insert(a);
    deps.onWrite?.(a);
    return { ok: true, status: "added", alert: a };
  };
  const when = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? new Date(t) : null;
  };
  return {
    /** The lesson flow stepped the child back (brief 4.4: three fails in a row). One alert per event. */
    raiseStepBack(i: StepBackInput): RaiseResult {
      const at = when(i.at);
      if (!at || !i.childId || !i.fromStep || i.toStep === "") return { ok: false, error: "childId, at, fromStep and toStep are required" };
      const id = i.eventId ? `al-step-${i.eventId}` : `al-step-${i.source}-${i.childId}-${at.getTime().toString(36)}-${i.itemId ?? "none"}`;
      return insert({
        id,
        childId: i.childId,
        kind: "step-back",
        source: i.source,
        at: at.toISOString(),
        day: localDay(at),
        deviceId: i.deviceId ?? null,
        detail: { fromStep: i.fromStep, toStep: i.toStep, itemId: i.itemId ?? null, toItemId: i.toItemId ?? null, consecutiveFails: i.consecutiveFails, sessionId: i.sessionId ?? null },
        message: stepBackMessage(i),
        acknowledgedAt: null,
      });
    },
    /** The daily check failed (brief 4.8). One alert per child, source and local day; a repeat that day is a duplicate. */
    raiseDailyCheckFailed(i: DailyCheckInput): RaiseResult {
      const at = when(i.at);
      if (!at || !i.childId || !REASON_TEXT[i.reason]) return { ok: false, error: "childId, at and a known reason are required" };
      const day = localDay(at);
      return insert({
        id: `al-check-${i.source}-${i.childId}-${day}`,
        childId: i.childId,
        kind: "daily-check-failed",
        source: i.source,
        at: at.toISOString(),
        day,
        deviceId: i.deviceId ?? null,
        detail: { reason: i.reason, humNasalance: i.humNasalance ?? null, papaNasalance: i.papaNasalance ?? null },
        message: `เช็กก่อนเล่นไม่ผ่าน: ${REASON_TEXT[i.reason]} · มมม ${fmt(i.humNasalance)} · ปาปา ${fmt(i.papaNasalance)} · ข้อมูลวันนี้ติดป้ายไว้`,
        acknowledgedAt: null,
      });
    },
    /** Newest first. */
    list(q: AlertQuery = {}): AlertRecord[] {
      const from = q.from?.getTime() ?? -Infinity;
      const to = q.to?.getTime() ?? Infinity;
      const all = q.source ? ofSource(deps.table.all(), q.source) : deps.table.all().slice();
      return all
        .filter((a) => {
          if (q.childId !== undefined && a.childId !== q.childId) return false;
          if (q.kinds && !q.kinds.includes(a.kind)) return false;
          if (q.unacknowledgedOnly && a.acknowledgedAt !== null) return false;
          const t = Date.parse(a.at);
          return t >= from && t < to;
        })
        .sort((a, b) => b.at.localeCompare(a.at));
    },
    /** The therapist has seen it (kept, only marked). */
    acknowledge(id: string): AlertRecord | undefined {
      const cur = deps.table.get(id);
      if (!cur || cur.acknowledgedAt) return cur;
      const next = deps.table.update(id, (a) => ({ ...a, acknowledgedAt: now().toISOString() }));
      if (next) deps.onWrite?.(next);
      return next;
    },
  };
}

export type AlertLog = ReturnType<typeof createAlertLog>;

/** One child's step backs from the lesson, newest first (each with its own source label; never added up across sources). */
export function stepBacksOf(alerts: readonly AlertRecord[], childId: string): AlertRecord[] {
  return alerts.filter((a) => a.kind === "step-back" && a.childId === childId).sort((a, b) => b.at.localeCompare(a.at));
}

/** Those the therapist has not marked as seen. */
export function openStepBacks(alerts: readonly AlertRecord[], childId: string): AlertRecord[] {
  return stepBacksOf(alerts, childId).filter((a) => a.acknowledgedAt === null);
}

let log: AlertLog | null = null;
function defaultLog(): AlertLog {
  if (!log) {
    log = createAlertLog({
      table: alertsTable(),
      onWrite: (a) => {
        if (SYNC_SOURCES.includes(a.source)) defaultOutbox().enqueue("alert", a.id);
      },
    });
  }
  return log;
}

export const raiseStepBack = (i: StepBackInput) => defaultLog().raiseStepBack(i);
export const raiseDailyCheckFailed = (i: DailyCheckInput) => defaultLog().raiseDailyCheckFailed(i);
export const listAlerts = (q?: AlertQuery) => defaultLog().list(q);
export const acknowledgeAlert = (id: string) => defaultLog().acknowledge(id);
/** Is the alert log saved on this device (and if not, why)? */
export const alertsStorageStatus = () => alertsTable().status();
export const subscribeAlerts = (l: () => void) => alertsTable().subscribe(l);
