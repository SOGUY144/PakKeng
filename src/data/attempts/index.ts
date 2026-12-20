import { attemptsTable, defaultOutbox } from "../local/tables";
import { audioAllowed } from "../registration";
import type { DataSource } from "../sources";
import { getDB } from "../store";
import { SYNC_SOURCES } from "../sync/types";
import { createAttemptLog, type AttemptLog, type AttemptQuery } from "./log";
import type { AppendResult, AttemptRecord, AttemptSink, NewAttempt, ParentRating } from "./types";

export * from "./types";
export { attemptId, createAttemptLog, normalizeAttempt, queryAttempts, type AttemptLog, type AttemptQuery } from "./log";

let log: AttemptLog | null = null;

/** The device's attempt log: written to local storage first; real-device tries are then queued for sync. */
function defaultLog(): AttemptLog {
  if (!log) {
    log = createAttemptLog({
      table: attemptsTable(),
      audioAllowed: (childId) => audioAllowed(getDB().children.find((c) => c.id === childId)?.registration),
      onWrite: (r) => {
        if (SYNC_SOURCES.includes(r.source)) defaultOutbox().enqueue("attempt", r.id);
      },
    });
  }
  return log;
}

/** Save one try. Idempotent: the same try (same id) saved again returns "duplicate" and changes nothing. */
export function appendAttempt(input: NewAttempt): AppendResult {
  return defaultLog().append(input);
}

/** The parent's "เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง" for a saved try (null clears it). */
export function rateAttempt(id: string, rating: ParentRating | null): AttemptRecord | undefined {
  return defaultLog().rate(id, rating);
}

export function listAttempts(q: AttemptQuery = {}): AttemptRecord[] {
  return defaultLog().list(q);
}

export function attemptsByChild(childId: string, source?: DataSource): AttemptRecord[] {
  return defaultLog().list({ childId, source });
}

/** Tries of the week containing `weekOf` (Monday 00:00 to next Monday, local time). */
export function attemptsInWeek(childId: string, weekOf: Date, source?: DataSource): AttemptRecord[] {
  return defaultLog().list({ childId, weekOf, source });
}

export function attemptsForItem(childId: string, itemId: string, source?: DataSource): AttemptRecord[] {
  return defaultLog().list({ childId, itemId, source });
}

/** Re-render hook point for a UI (useSyncExternalStore(subscribeAttempts, …)). */
export function subscribeAttempts(listener: () => void): () => void {
  return attemptsTable().subscribe(listener);
}

/** Is the attempt log saved on this device (and if not, why)? */
export function attemptsStorageStatus() {
  return attemptsTable().status();
}

/** The sink the lesson flow (#6) writes to. */
export const localAttemptSink: AttemptSink = { append: appendAttempt, rate: rateAttempt };
