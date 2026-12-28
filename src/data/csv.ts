import type { AttemptRecord } from "./attempts/types";
import { PARENT_RATING_LABEL } from "./attempts/types";
import { isMeasured } from "./listenRound";
import { GAME_LABEL, type Session } from "./schema";
import { SOURCE_LABEL, type DataSource } from "./sources";

/**
 * CSV export (brief 4.9 "export CSV"). UTF-8 with a byte-order mark and CRLF line ends, so Excel on Windows and Mac
 * opens Thai text correctly. Sample (seeded) rows are left out unless asked for; demo rows are always labelled in
 * `source` / `source_label`. Empty cell = no value (never 0 for a missing reading). Columns: docs/DATA_MODEL.md.
 */
export const BOM = "﻿";
const EOL = "\r\n";

export interface CsvColumn<T> {
  header: string;
  description: string;
  get: (r: T) => string | number | boolean | null | undefined;
  /** Free text: guarded against spreadsheet formula injection. */
  text?: boolean;
}

/** One cell: empty for null/undefined; quoted when needed; text starting with = + - @ is prefixed with ' (not run as a formula). */
export function csvCell(v: string | number | boolean | null | undefined, text = false): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" && !Number.isFinite(v)) return "";
  let s = String(v);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.get(r), c.text)).join(","));
  return BOM + lines.join(EOL) + EOL;
}

export const ATTEMPT_COLUMNS: readonly CsvColumn<AttemptRecord>[] = [
  { header: "attempt_id", description: "Stable id of the try (same try = same id)", get: (a) => a.id, text: true },
  { header: "child_code", description: "Child code (never a name)", get: (a) => a.childId, text: true },
  { header: "source", description: "device = real device · demo = simulated signal · sample = seeded example", get: (a) => a.source },
  { header: "source_label", description: "Thai label of the source", get: (a) => SOURCE_LABEL[a.source] },
  { header: "device_id", description: "Device that measured the try (mock-… for the demo signal)", get: (a) => a.deviceId, text: true },
  { header: "fw", description: "Firmware version reported by the device", get: (a) => a.fw, text: true },
  { header: "session_id", description: "Round / lesson run the try belongs to", get: (a) => a.sessionId, text: true },
  { header: "lesson_id", description: "Lesson id from the lesson flow", get: (a) => a.lessonId, text: true },
  { header: "step_id", description: "Step of the plan / lesson", get: (a) => a.stepId, text: true },
  { header: "item_id", description: "Word-bank item id", get: (a) => a.itemId, text: true },
  { header: "word", description: "Word / syllable / sentence shown", get: (a) => a.word, text: true },
  { header: "attempt_no", description: "1-based try number of the item in its run", get: (a) => a.attemptNo },
  { header: "started_at", description: "Start of the try, ISO 8601 UTC", get: (a) => a.startedAt },
  { header: "ended_at", description: "End of the try, ISO 8601 UTC", get: (a) => a.endedAt },
  { header: "recorded_at", description: "When the record was first saved on the device, ISO 8601 UTC", get: (a) => a.recordedAt },
  { header: "nasalance_pct", description: "nasal ÷ (nasal + oral) × 100 over the voiced part; empty = signal not usable", get: (a) => a.nasalance },
  { header: "nasal_db", description: "Nasal microphone level, dBFS", get: (a) => a.nasalDb },
  { header: "oral_db", description: "Oral microphone level, dBFS", get: (a) => a.oralDb },
  { header: "airflow", description: "Nasal airflow metric; empty = no airflow sensor (never 0 for missing)", get: (a) => a.airflow },
  { header: "seq_first", description: "First device packet sequence number of the try", get: (a) => a.seq?.first },
  { header: "seq_last", description: "Last device packet sequence number of the try", get: (a) => a.seq?.last },
  { header: "cue_shown", description: "The live visual cue was shown during the try (true/false)", get: (a) => a.cueShown },
  { header: "cue_schedule", description: "Cue fading schedule: every / half / summary-5 / none", get: (a) => a.cueSchedule },
  { header: "parent_rating", description: "same / different / empty (not rated)", get: (a) => a.parentRating },
  { header: "parent_rating_label", description: "เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง", get: (a) => (a.parentRating ? PARENT_RATING_LABEL[a.parentRating] : null) },
  { header: "rated_at", description: "When the parent rated, ISO 8601 UTC", get: (a) => a.ratedAt },
  { header: "usable", description: "Signal usable (true/false)", get: (a) => a.pass.usable },
  { header: "within_threshold", description: "Nasalance within the plan threshold; empty = not judged", get: (a) => a.pass.withinThreshold },
  { header: "passed", description: "Overall pass decided by the lesson flow (true/false)", get: (a) => a.pass.passed },
  { header: "issue", description: "Why the signal was not usable: quiet / loud / lost / channel", get: (a) => a.issue },
  { header: "probe", description: "Part of the weekly probe (untrained words, no cue)", get: (a) => a.probe },
  { header: "daily_check", description: "Daily check result of that day: pass / fail / not-run", get: (a) => a.dailyCheck },
  { header: "audio_ref", description: "Reference to the stored clip; empty without parental consent", get: (a) => a.audioRef, text: true },
];

/** A listening round judged and measured nothing: its cell is empty, not a criterion or a 0. */
const judged = (s: Session, v: number | undefined) => (isMeasured(s) ? v : null);

export const SESSION_COLUMNS: readonly CsvColumn<Session>[] = [
  { header: "session_id", description: "Stable id of the round", get: (s) => s.id, text: true },
  { header: "child_code", description: "Child code (never a name)", get: (s) => s.childId, text: true },
  { header: "source", description: "device / demo / sample", get: (s) => s.source },
  { header: "source_label", description: "Thai label of the source", get: (s) => SOURCE_LABEL[s.source] },
  { header: "device_id", description: "Device of the round (empty for rounds saved before schema v2)", get: (s) => s.deviceId, text: true },
  { header: "fw", description: "Firmware version", get: (s) => s.fw, text: true },
  { header: "started_at", description: "Start of the round, ISO 8601 UTC", get: (s) => s.startedAt },
  { header: "duration_sec", description: "Practice time in seconds", get: (s) => s.durationSec },
  { header: "game", description: "Game id", get: (s) => s.game },
  { header: "game_label", description: "Thai game name", get: (s) => GAME_LABEL[s.game] },
  { header: "level", description: "Plan level 1–3 at the time", get: (s) => s.level },
  { header: "words", description: "Words of the round, space separated", get: (s) => s.words.join(" "), text: true },
  { header: "oral_threshold", description: "Oral criterion of the plan (%); empty for a listening round", get: (s) => judged(s, s.oralThreshold) },
  { header: "gate_threshold", description: "Nasal-gate criterion of the plan (%); empty for a listening round", get: (s) => judged(s, s.gateThreshold) },
  { header: "attempts", description: "Tries judged on the oral criterion (call rounds: all detected tries); empty for a listening round", get: (s) => judged(s, s.attempts) },
  { header: "passed", description: "Tries that met the oral criterion (call rounds: tries with usable signal); empty for a listening round", get: (s) => judged(s, s.passed) },
  { header: "usable_attempts", description: "Tries with usable signal (empty for older rounds and listening rounds)", get: (s) => judged(s, s.usableAttempts) },
  { header: "mean_nasal_oral", description: "Mean nasal % on oral-target words", get: (s) => s.meanNasalOral },
  { header: "gate_attempts", description: "Tries at the nasal-word gate", get: (s) => s.gate?.attempts },
  { header: "gate_passed", description: "Gate tries that met the gate criterion", get: (s) => s.gate?.passed },
  { header: "gate_mean_nasal", description: "Mean nasal % at the gate", get: (s) => s.gate?.meanNasal },
  { header: "stars", description: "Stars of the round", get: (s) => s.stars },
  { header: "measured", description: "false = the listening game: a practice day with no tries and no values", get: (s) => s.measured !== false },
  { header: "ended_early", description: "Ended early by the user (true/false)", get: (s) => s.endedEarly },
];

export interface ExportOptions {
  /** Include seeded sample rows (default false). */
  includeSample?: boolean;
  /** Only these sources (default: device and demo, plus sample when includeSample). */
  sources?: DataSource[];
  childId?: string;
}

function keep<T extends { source: DataSource; childId: string }>(rows: readonly T[], o: ExportOptions): T[] {
  const sources = o.sources ?? (o.includeSample ? ["device", "demo", "sample"] : ["device", "demo"]);
  return rows.filter((r) => sources.includes(r.source) && (o.includeSample || r.source !== "sample") && (o.childId === undefined || r.childId === o.childId));
}

/** All tries as CSV, oldest first. */
export function attemptsCsv(attempts: readonly AttemptRecord[], o: ExportOptions = {}): string {
  const rows = keep(attempts, o).sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.attemptNo - b.attemptNo);
  return toCsv(rows, ATTEMPT_COLUMNS);
}

/** All rounds as CSV, oldest first. */
export function sessionsCsv(sessions: readonly Session[], o: ExportOptions = {}): string {
  const rows = keep(sessions, o).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return toCsv(rows, SESSION_COLUMNS);
}

/** "pakkeng-attempts-C-014-2026-12-20.csv" (child code and local date; no names). */
export function csvFileName(kind: "attempts" | "sessions", now: Date, childId?: string): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `pakkeng-${kind}${childId ? `-${childId.replace(/[^A-Za-z0-9._-]/g, "_")}` : ""}-${d}.csv`;
}
