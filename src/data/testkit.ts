/**
 * Test helpers only (imported by *.test.ts files, never by the app). Synthetic values — no real child data.
 */
import { normalizeAttempt } from "./attempts/log";
import type { AttemptRecord, NewAttempt } from "./attempts/types";

export const DEVICE = { deviceId: "pk-esp32-01", fw: "0.4.2", kind: "device" as const };
export const MOCK = { deviceId: "mock-browser", fw: null, kind: "demo" as const };

/** A try at `at` (ISO) lasting 1.5 s, passed, usable, cue shown; override anything. */
export function newAttempt(over: Partial<NewAttempt> = {}, at = "2026-12-14T09:00:00.000Z"): NewAttempt {
  const start = over.startedAt ?? at;
  return {
    childId: "C-014",
    device: DEVICE,
    sessionId: "d-runner-test",
    lessonId: "L1",
    stepId: "s1",
    itemId: "pa",
    word: "ปา",
    attemptNo: 1,
    startedAt: start,
    endedAt: new Date(Date.parse(start) + 1500).toISOString(),
    nasalance: 22.5,
    nasalDb: -31.2,
    oralDb: -18.4,
    seq: { first: 1200, last: 1230 },
    cueShown: true,
    cueSchedule: "every",
    pass: { usable: true, withinThreshold: true, passed: true },
    ...over,
  };
}

/** A stored record built the way the log builds it (for pure functions that take records). */
export function attemptRecord(over: Partial<NewAttempt> = {}, extra: Partial<AttemptRecord> = {}): AttemptRecord {
  const n = normalizeAttempt(newAttempt(over), new Date("2026-12-20T00:00:00.000Z"), () => true);
  if (!n.ok) throw new Error(n.errors.join("; "));
  return { ...n.record, ...extra };
}

/** `n` tries of one item, one minute apart from `startIso`, numbered 1..n. */
export function series(n: number, startIso: string, f: (i: number) => Partial<NewAttempt> = () => ({}), extra: (i: number) => Partial<AttemptRecord> = () => ({})): AttemptRecord[] {
  return Array.from({ length: n }, (_, i) => attemptRecord({ startedAt: new Date(Date.parse(startIso) + i * 60_000).toISOString(), attemptNo: i + 1, ...f(i) }, extra(i)));
}
