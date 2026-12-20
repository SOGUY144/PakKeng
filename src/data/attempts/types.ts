import type { DataSource } from "../sources";

/**
 * One spoken attempt at one practice item (brief 4.9 "บันทึก 3 ค่าแยกกัน ทุกคำ ทุกครั้ง พร้อมเสียงและ device ID").
 * Additive to the per-round Session: rounds keep being saved as before; attempts carry the per-try detail.
 */

/** The parent's judgement after the child spoke (brief 4.5) — never "right/wrong". */
export type ParentRating = "same" | "different";
export const PARENT_RATING_LABEL: Record<ParentRating, string> = { same: "เหมือนตัวอย่าง", different: "ไม่เหมือนตัวอย่าง" };

/** The visual-cue fading schedule the therapist set (brief 4.7): every try → half → a summary every 5 → none. */
export type CueSchedule = "every" | "half" | "summary-5" | "none";
export const CUE_SCHEDULES: readonly CueSchedule[] = ["every", "half", "summary-5", "none"];

/** Why a try's signal could not be used (device/signal trouble, never the child's failure). */
export type SignalIssue = "quiet" | "loud" | "lost" | "channel";
export const SIGNAL_ISSUES: readonly SignalIssue[] = ["quiet", "loud", "lost", "channel"];

/** Result of the daily 15-second check (brief 4.8) on the day of the try. */
export type DailyCheck = "pass" | "fail" | "not-run";

/**
 * The device behind a try, as the signal layer reports it (#1's currentDevice()). Accepted as a parameter —
 * this module does not import src/signal. `kind` "demo" = the labelled simulated signal (mock device).
 */
export interface DeviceInfo {
  deviceId: string;
  fw: string | null;
  kind: "demo" | "device";
}

export interface PassFlags {
  /** The signal of this try was usable (loud enough, not clipped, both channels, not lost). */
  usable: boolean;
  /** Nasalance within the plan's threshold for this item; null = not judged (unusable try, or no threshold). */
  withinThreshold: boolean | null;
  /** The lesson flow's overall pass for this try (#6 decides; brief 4.4 needs the word said right AND the value). */
  passed: boolean;
}

export interface AttemptRecord {
  /** Stable id: saving the same try again never makes a second record. */
  id: string;
  childId: string;
  source: DataSource;
  /** null only for seeded sample records. "mock-…" ids for the demo signal. */
  deviceId: string | null;
  fw: string | null;
  /** The round / lesson run this try belongs to (Session.id when there is one). */
  sessionId: string | null;
  lessonId: string | null;
  stepId: string | null;
  /** Word-bank item id (#7) and the text shown. */
  itemId: string;
  word: string;
  /** 1-based try number of this item within its run. */
  attemptNo: number;
  startedAt: string;
  endedAt: string;
  /** When this record was first written on this device. */
  recordedAt: string;
  /** Nasalance % = nasal ÷ (nasal + oral) × 100 over the voiced part; null when the signal was not usable. */
  nasalance: number | null;
  /** Mean level of the nasal / oral microphone over the voiced part, in dBFS (≤ 0); null when unknown. */
  nasalDb: number | null;
  oralDb: number | null;
  /** Nasal airflow metric from the airflow sensor. ABSENT when there is no sensor — never 0 for "no data". */
  airflow?: number;
  /** Packet sequence numbers covered by the try (from the device), null when the source has none. */
  seq: { first: number; last: number } | null;
  /** Whether the live visual cue was shown during this try, and the fading schedule in force. */
  cueShown: boolean;
  cueSchedule: CueSchedule | null;
  parentRating: ParentRating | null;
  ratedAt: string | null;
  pass: PassFlags;
  issue: SignalIssue | null;
  /** Part of the weekly probe (untrained words, no visual cue — brief 4.7); its result heads the weekly summary. */
  probe: boolean;
  dailyCheck: DailyCheck | null;
  /** Reference to a stored audio clip; null unless the parent's consent is recorded (see registration.ts). */
  audioRef: string | null;
}

/** What the lesson flow hands over for one try. Optional fields default as documented on AttemptRecord. */
export interface NewAttempt {
  id?: string;
  childId: string;
  /** Required for demo/device tries; the record's source is device.kind. */
  device?: DeviceInfo;
  /** Only to write seeded sample records (no device); otherwise taken from device.kind. */
  source?: DataSource;
  sessionId?: string | null;
  lessonId?: string | null;
  stepId?: string | null;
  itemId: string;
  word: string;
  attemptNo: number;
  startedAt: string;
  endedAt: string;
  nasalance: number | null;
  nasalDb?: number | null;
  oralDb?: number | null;
  airflow?: number | null;
  seq?: { first: number; last: number } | null;
  cueShown: boolean;
  cueSchedule?: CueSchedule | null;
  parentRating?: ParentRating | null;
  pass: PassFlags;
  issue?: SignalIssue | null;
  probe?: boolean;
  dailyCheck?: DailyCheck | null;
  audioRef?: string | null;
}

export type AppendResult =
  | { ok: true; status: "added" | "duplicate"; record: AttemptRecord; warnings: string[] }
  | { ok: false; errors: string[] };

/**
 * Where the lesson flow (#6) sends tries. The local sink writes them on this device first and queues device tries
 * for sync; a test can pass its own sink.
 */
export interface AttemptSink {
  append(input: NewAttempt): AppendResult;
  /** The parent's rating, which arrives after the try. null clears it. */
  rate(id: string, rating: ParentRating | null): AttemptRecord | undefined;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown) => typeof x === "string";
const strOrNull = (x: unknown) => x === null || typeof x === "string";
const numOrNull = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x));

/** Shape check for records read back from storage (anything else is kept aside, not dropped). */
export function isAttemptRecord(x: unknown): x is AttemptRecord {
  if (!isObj(x)) return false;
  const p = x.pass;
  return (
    str(x.id) &&
    str(x.childId) &&
    (x.source === "sample" || x.source === "demo" || x.source === "device") &&
    strOrNull(x.deviceId) &&
    str(x.itemId) &&
    typeof x.attemptNo === "number" &&
    str(x.startedAt) &&
    str(x.endedAt) &&
    numOrNull(x.nasalance) &&
    (x.airflow === undefined || (typeof x.airflow === "number" && Number.isFinite(x.airflow))) &&
    isObj(p) &&
    typeof p.usable === "boolean" &&
    typeof p.passed === "boolean" &&
    (x.parentRating === null || x.parentRating === "same" || x.parentRating === "different") &&
    typeof x.probe === "boolean" &&
    strOrNull(x.audioRef)
  );
}
