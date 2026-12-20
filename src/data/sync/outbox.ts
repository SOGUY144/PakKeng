import type { Collection } from "../local/collection";
import type { OutboxItem, SyncAdapter, SyncEnvelope, SyncKind } from "./types";

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
  /** 0..1; the delay is spread over ±25 % so many devices do not retry in step. Tests pass a fixed value. */
  random: () => number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 5_000, maxMs: 15 * 60_000, random: Math.random };

/** Delay before try n+1 after n failures: base·2^(n−1), capped, ±25 % jitter. */
export function backoffMs(tries: number, o: BackoffOptions = DEFAULT_BACKOFF): number {
  const raw = Math.min(o.maxMs, o.baseMs * 2 ** Math.max(0, tries - 1));
  return Math.round(raw * (0.75 + 0.5 * o.random()));
}

export type FlushStatus = "sent" | "nothing-due" | "not-configured" | "busy" | "failed";

export interface FlushReport {
  status: FlushStatus;
  sent: number;
  failed: number;
  /** Items whose local record no longer exists (deleted on purpose): dropped from the queue. */
  gone: number;
  stuck: number;
  pending: number;
}

export interface Outbox {
  /** Queue a record (idempotent: one item per kind+id; a change while queued just bumps its version). */
  enqueue(kind: SyncKind, recordId: string): OutboxItem;
  items(): readonly OutboxItem[];
  pendingCount(): number;
  /** Send what is due. `resolve` reads the record from local storage (undefined = it was deleted). */
  flush(adapter: SyncAdapter, resolve: (kind: SyncKind, id: string) => unknown): Promise<FlushReport>;
  /** Drop items of records deleted on purpose (e.g. "clear demo plays"). */
  forget(pred: (item: OutboxItem) => boolean): number;
}

export function createOutbox(deps: { table: Collection<OutboxItem>; now?: () => Date; backoff?: BackoffOptions; batchSize?: number }): Outbox {
  const now = deps.now ?? (() => new Date());
  const backoff = deps.backoff ?? DEFAULT_BACKOFF;
  const batchSize = deps.batchSize ?? 50;
  const t = deps.table;
  let flushing = false;

  const counts = () => {
    const all = t.all();
    return { stuck: all.filter((i) => i.state === "stuck").length, pending: all.filter((i) => i.state === "pending").length };
  };

  return {
    enqueue(kind, recordId) {
      const id = `${kind}:${recordId}`;
      const at = now().toISOString();
      const cur = t.get(id);
      const item: OutboxItem = cur
        ? { ...cur, version: cur.version + 1, tries: 0, nextAttemptAt: at, lastError: null, state: "pending" }
        : { id, kind, recordId, enqueuedAt: at, version: 1, tries: 0, nextAttemptAt: at, lastError: null, state: "pending" };
      t.put(item);
      return item;
    },
    items: () => t.all(),
    pendingCount: () => counts().pending,
    async flush(adapter, resolve) {
      if (flushing) return { status: "busy", sent: 0, failed: 0, gone: 0, ...counts() };
      if (!adapter.configured) return { status: "not-configured", sent: 0, failed: 0, gone: 0, ...counts() };
      flushing = true;
      try {
        const nowMs = now().getTime();
        const due = t
          .all()
          .filter((i) => i.state === "pending" && Date.parse(i.nextAttemptAt) <= nowMs)
          .sort((a, b) => a.enqueuedAt.localeCompare(b.enqueuedAt))
          .slice(0, batchSize);
        if (due.length === 0) return { status: "nothing-due", sent: 0, failed: 0, gone: 0, ...counts() };

        let gone = 0;
        const batch: SyncEnvelope[] = [];
        const sentVersion = new Map<string, number>();
        for (const i of due) {
          const payload = resolve(i.kind, i.recordId);
          if (payload === undefined) {
            t.removeWhere((x) => x.id === i.id);
            gone += 1;
            continue;
          }
          batch.push({ key: i.id, kind: i.kind, id: i.recordId, payload });
          sentVersion.set(i.id, i.version);
        }
        if (batch.length === 0) return { status: "nothing-due", sent: 0, failed: 0, gone, ...counts() };

        const fail = (key: string, error: string, permanent: boolean) => {
          t.update(key, (i) => {
            if (i.version !== sentVersion.get(key)) return i; // changed while in flight: send the new version next
            const tries = i.tries + 1;
            return permanent
              ? { ...i, tries, lastError: error, state: "stuck" as const }
              : { ...i, tries, lastError: error, nextAttemptAt: new Date(now().getTime() + backoffMs(tries, backoff)).toISOString() };
          });
        };

        let result;
        try {
          result = await adapter.push(batch);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          for (const b of batch) fail(b.key, msg, false);
          return { status: "failed", sent: 0, failed: batch.length, gone, ...counts() };
        }

        const accepted = new Set(result.accepted);
        const rejected = new Map((result.rejected ?? []).map((r) => [r.key, r]));
        let sent = 0;
        let failed = 0;
        for (const b of batch) {
          if (accepted.has(b.key)) {
            // remove only if the record did not change while it was being sent
            t.removeWhere((i) => i.id === b.key && i.version === sentVersion.get(b.key));
            sent += 1;
          } else {
            const r = rejected.get(b.key);
            fail(b.key, r?.error ?? "not acknowledged by the server", r ? !r.retryable : false);
            failed += 1;
          }
        }
        return { status: failed > 0 ? "failed" : "sent", sent, failed, gone, ...counts() };
      } finally {
        flushing = false;
      }
    },
    forget(pred) {
      return t.removeWhere(pred);
    },
  };
}

/**
 * Keep trying in the background: every `intervalMs`, and as soon as the browser says it is back online.
 * Returns a stop function. With the NoopAdapter this does nothing but report "not-configured".
 */
export function startAutoSync(opts: {
  outbox: Outbox;
  adapter: SyncAdapter;
  resolve: (kind: SyncKind, id: string) => unknown;
  intervalMs?: number;
  onReport?: (r: FlushReport) => void;
  target?: { addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void } | null;
}): () => void {
  const run = () => {
    void opts.outbox.flush(opts.adapter, opts.resolve).then((r) => opts.onReport?.(r));
  };
  const timer = setInterval(run, opts.intervalMs ?? 30_000);
  const target = opts.target === undefined ? (typeof window !== "undefined" ? window : null) : opts.target;
  target?.addEventListener("online", run);
  run();
  return () => {
    clearInterval(timer);
    target?.removeEventListener("online", run);
  };
}
