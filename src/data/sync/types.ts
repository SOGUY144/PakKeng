import type { DataSource } from "../sources";

/**
 * Offline-first sync (brief 4.11 "เก็บข้อมูลไว้ในเครื่องได้ตอนเน็ตหลุด แล้วค่อยซิงก์").
 * Records are always written on this device first; the outbox only holds *references* (kind + id) to them, so it
 * stays small, never duplicates the data, and always sends the latest version of a record.
 */
export type SyncKind = "attempt" | "session" | "alert" | "child" | "monthly-plan";

/** Which sources ever leave the device. Prototype default: real-device records only — demo and sample stay local. */
export const SYNC_SOURCES: readonly DataSource[] = ["device"];

export interface OutboxItem {
  /** `${kind}:${recordId}` — one pending item per record however often it changes. */
  id: string;
  kind: SyncKind;
  recordId: string;
  enqueuedAt: string;
  /** Bumped on every enqueue; an item sent at version n is only removed if it is still at n (no lost update). */
  version: number;
  /** Failed sends so far (reset when the record changes again). */
  tries: number;
  nextAttemptAt: string;
  lastError: string | null;
  /** "stuck" = the server refused it as invalid: kept and shown, never retried blindly, never dropped silently. */
  state: "pending" | "stuck";
}

/** What an adapter receives: the record itself, read from local storage at send time. */
export interface SyncEnvelope {
  /** Outbox item id (`kind:recordId`) — the idempotency key; the server must upsert by it. */
  key: string;
  kind: SyncKind;
  id: string;
  payload: unknown;
}

export interface SyncResult {
  /** Keys the server stored (or already had — a repeat is not an error). */
  accepted: string[];
  /** Keys refused. retryable=false: the payload itself is wrong, so trying again will not help. */
  rejected?: { key: string; error: string; retryable: boolean }[];
}

/** The one thing a backend must provide. No backend is chosen yet (see docs/BACKEND_PLAN.md). */
export interface SyncAdapter {
  readonly name: string;
  /** False = nothing to send to: the outbox keeps everything and does not count it as a failure. */
  readonly configured: boolean;
  push(batch: SyncEnvelope[]): Promise<SyncResult>;
}

/** The adapter in use until a backend is chosen: sends nothing, so every record stays queued on this device. */
export const NoopAdapter: SyncAdapter = {
  name: "noop",
  configured: false,
  push: async () => ({ accepted: [] }),
};

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

export function isOutboxItem(x: unknown): x is OutboxItem {
  return (
    isObj(x) &&
    typeof x.id === "string" &&
    typeof x.kind === "string" &&
    typeof x.recordId === "string" &&
    typeof x.version === "number" &&
    typeof x.tries === "number" &&
    typeof x.nextAttemptAt === "string" &&
    (x.state === "pending" || x.state === "stuck")
  );
}
