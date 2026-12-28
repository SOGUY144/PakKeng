import type { DataSource } from "../sources";

/**
 * Alerts for the therapist's dashboard (brief 4.9 "แจ้งเตือนเมื่อน้องถูกถอยด่าน หรือเช็กก่อนเล่นไม่ผ่าน").
 * Data only: they are raised by the lesson flow / daily check, stored here and listed for a dashboard.
 * They point at what to look at first; they are not a diagnosis.
 */
export type AlertKind = "step-back" | "daily-check-failed";

/** Why the daily 15-second check failed (brief 4.8). */
export type CheckFailure = "not-separated" | "no-signal" | "too-quiet" | "other";

export interface StepBackDetail {
  /** Step / level ids of the plan (or of the lesson flow when there is no monthly plan). */
  fromStep: string;
  /** null = the word bank has no easier word: the child kept the same one. */
  toStep: string | null;
  itemId: string | null;
  /** The easier word the lesson went to (absent on records written before 28 ธ.ค. 2569). */
  toItemId?: string | null;
  /** Fails in a row that triggered the step back (brief 4.4: 3). */
  consecutiveFails: number;
  sessionId: string | null;
}

/** What the check saw when `reason` is "other": without it the cause is lost. */
export type CheckCause = "channel-dead" | "clipped" | "room-too-loud";

export interface DailyCheckDetail {
  reason: CheckFailure;
  /** Absent on records written before 28 ธ.ค. 2569 and whenever `reason` already says it. */
  cause?: CheckCause;
  /** Nasalance of the hummed "มมม" and of "ปาปา" (null when not measured). */
  humNasalance: number | null;
  papaNasalance: number | null;
}

export interface AlertRecord {
  id: string;
  childId: string;
  kind: AlertKind;
  source: DataSource;
  /** When it happened, and its local calendar day (YYYY-MM-DD). */
  at: string;
  day: string;
  deviceId: string | null;
  detail: StepBackDetail | DailyCheckDetail;
  /** Thai, therapist-facing, one line. */
  message: string;
  acknowledgedAt: string | null;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

export function isAlertRecord(x: unknown): x is AlertRecord {
  return (
    isObj(x) &&
    typeof x.id === "string" &&
    typeof x.childId === "string" &&
    (x.kind === "step-back" || x.kind === "daily-check-failed") &&
    (x.source === "sample" || x.source === "demo" || x.source === "device") &&
    typeof x.at === "string" &&
    typeof x.day === "string" &&
    isObj(x.detail) &&
    typeof x.message === "string" &&
    (x.acknowledgedAt === null || typeof x.acknowledgedAt === "string")
  );
}
