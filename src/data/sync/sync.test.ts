import { afterEach, describe, expect, it, vi } from "vitest";
import { appendAttempt } from "../attempts";
import { createCollection } from "../local/collection";
import { memoryStorage } from "../local/kv";
import { attemptsTable } from "../local/tables";
import { newAttempt } from "../testkit";
import { backoffMs, createOutbox, flushOutbox, isOutboxItem, NoopAdapter, startAutoSync, type OutboxItem, type SyncAdapter, type SyncEnvelope, type SyncResult } from "./index";

const KEY = "t:outbox:v1";
const T0 = new Date("2026-12-20T03:00:00.000Z");
const fixedBackoff = { baseMs: 1_000, maxMs: 60_000, random: () => 0.5 };

function setup(storage = memoryStorage()) {
  let now = T0;
  const table = createCollection<OutboxItem>({ key: KEY, version: 1, storage, isItem: isOutboxItem });
  const outbox = createOutbox({ table, now: () => now, backoff: fixedBackoff });
  const records = new Map<string, unknown>([
    ["a1", { id: "a1", v: 1 }],
    ["a2", { id: "a2", v: 1 }],
  ]);
  const resolve = (_k: string, id: string) => records.get(id);
  return { storage, table, outbox, records, resolve, at: (ms: number) => (now = new Date(T0.getTime() + ms)) };
}

/** A fake server: stores by key (so a repeat is harmless), can be told to fail the next calls. */
function fakeServer() {
  const stored = new Map<string, unknown>();
  const calls: SyncEnvelope[][] = [];
  let failNext = 0;
  let reject: { key: string; retryable: boolean } | null = null;
  const adapter: SyncAdapter = {
    name: "fake",
    configured: true,
    async push(batch): Promise<SyncResult> {
      calls.push(batch);
      if (failNext > 0) {
        failNext -= 1;
        throw new Error("network down");
      }
      const out: SyncResult = { accepted: [], rejected: [] };
      for (const b of batch) {
        if (reject && b.key === reject.key) out.rejected!.push({ key: b.key, error: "invalid payload", retryable: reject.retryable });
        else {
          stored.set(b.key, b.payload);
          out.accepted.push(b.key);
        }
      }
      return out;
    },
  };
  return { adapter, stored, calls, failTimes: (n: number) => (failNext = n), rejectKey: (key: string, retryable: boolean) => (reject = { key, retryable }) };
}

describe("outbox — local first, then sync", () => {
  it("with the NoopAdapter nothing is sent and nothing is lost or counted as a failure", async () => {
    const { outbox, resolve } = setup();
    outbox.enqueue("attempt", "a1");
    const r = await outbox.flush(NoopAdapter, resolve);
    expect(r).toMatchObject({ status: "not-configured", sent: 0, pending: 1 });
    expect(outbox.items()[0]).toMatchObject({ tries: 0, state: "pending" });
  });

  it("fail → retry after the backoff → success, then the item is gone", async () => {
    const { outbox, resolve, at } = setup();
    const server = fakeServer();
    outbox.enqueue("attempt", "a1");
    server.failTimes(1);
    expect(await outbox.flush(server.adapter, resolve)).toMatchObject({ status: "failed", failed: 1, pending: 1 });
    const item = outbox.items()[0];
    expect(item).toMatchObject({ tries: 1, lastError: "network down" });
    expect(Date.parse(item.nextAttemptAt) - T0.getTime()).toBe(backoffMs(1, fixedBackoff));
    // not due yet: nothing is sent
    at(500);
    expect(await outbox.flush(server.adapter, resolve)).toMatchObject({ status: "nothing-due" });
    expect(server.calls).toHaveLength(1);
    // due: sent and removed
    at(1_000);
    expect(await outbox.flush(server.adapter, resolve)).toMatchObject({ status: "sent", sent: 1, pending: 0 });
    expect(server.stored.get("attempt:a1")).toEqual({ id: "a1", v: 1 });
    expect(outbox.items()).toHaveLength(0);
  });

  it("duplicates are ignored: one queue item per record, and a repeat delivery is harmless", async () => {
    const { outbox, resolve } = setup();
    const server = fakeServer();
    outbox.enqueue("attempt", "a1");
    outbox.enqueue("attempt", "a1");
    outbox.enqueue("attempt", "a1");
    expect(outbox.items()).toHaveLength(1);
    await outbox.flush(server.adapter, resolve);
    // the same record queued again later (e.g. another tab) is upserted by key on the server: still one copy
    outbox.enqueue("attempt", "a1");
    await outbox.flush(server.adapter, resolve);
    expect([...server.stored.keys()]).toEqual(["attempt:a1"]);
  });

  it("survives a reload: the queue, its tries and its retry time are kept", async () => {
    const s = memoryStorage();
    const a = setup(s);
    a.outbox.enqueue("attempt", "a1");
    const server = fakeServer();
    server.failTimes(1);
    await a.outbox.flush(server.adapter, a.resolve);
    const b = setup(s);
    expect(b.outbox.items()).toEqual(a.outbox.items());
    expect(b.outbox.items()[0]).toMatchObject({ tries: 1, recordId: "a1" });
  });

  it("backoff doubles per failure, is capped, and jitter stays within ±25 %", () => {
    expect([1, 2, 3, 4].map((n) => backoffMs(n, fixedBackoff))).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(backoffMs(30, fixedBackoff)).toBe(60_000);
    expect(backoffMs(1, { ...fixedBackoff, random: () => 0 })).toBe(750);
    expect(backoffMs(1, { ...fixedBackoff, random: () => 1 })).toBe(1_250);
  });

  it("a record changed while it was being sent is not dropped: the newer version goes next", async () => {
    const { outbox, records, resolve } = setup();
    const stored = new Map<string, unknown>();
    const slow: SyncAdapter = {
      name: "slow",
      configured: true,
      async push(batch) {
        // the parent rates the try while the first version is on the wire
        records.set("a1", { id: "a1", v: 2 });
        outbox.enqueue("attempt", "a1");
        for (const b of batch) stored.set(b.key, b.payload);
        return { accepted: batch.map((b) => b.key) };
      },
    };
    outbox.enqueue("attempt", "a1");
    await outbox.flush(slow, resolve);
    expect(outbox.items()).toHaveLength(1);
    await outbox.flush(slow, resolve);
    expect(stored.get("attempt:a1")).toEqual({ id: "a1", v: 2 });
  });

  it("a payload the server refuses as invalid is kept as 'stuck' (visible), never retried blindly or dropped", async () => {
    const { outbox, resolve, at } = setup();
    const server = fakeServer();
    server.rejectKey("attempt:a2", false);
    outbox.enqueue("attempt", "a1");
    outbox.enqueue("attempt", "a2");
    expect(await outbox.flush(server.adapter, resolve)).toMatchObject({ sent: 1, failed: 1, stuck: 1, pending: 0 });
    at(10 * 60_000);
    await outbox.flush(server.adapter, resolve);
    expect(server.calls).toHaveLength(1);
    expect(outbox.items()[0]).toMatchObject({ recordId: "a2", state: "stuck", lastError: "invalid payload" });
  });

  it("a record deleted on purpose before it was sent leaves the queue without an error", async () => {
    const { outbox, records, resolve } = setup();
    outbox.enqueue("attempt", "a1");
    records.delete("a1");
    expect(await outbox.flush(fakeServer().adapter, resolve)).toMatchObject({ gone: 1, pending: 0 });
  });

  it("two flushes at once: the second waits its turn (no double send)", async () => {
    const { outbox, resolve } = setup();
    const server = fakeServer();
    outbox.enqueue("attempt", "a1");
    const [a, b] = await Promise.all([outbox.flush(server.adapter, resolve), outbox.flush(server.adapter, resolve)]);
    expect([a.status, b.status].sort()).toEqual(["busy", "sent"]);
    expect(server.calls).toHaveLength(1);
  });
});

describe("background sync", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("flushes at start, on every interval and when the browser is back online; stop() ends it", async () => {
    vi.useFakeTimers();
    const { outbox, resolve } = setup();
    const server = fakeServer();
    const listeners = new Map<string, () => void>();
    const target = { addEventListener: (t: string, f: () => void) => void listeners.set(t, f), removeEventListener: (t: string) => void listeners.delete(t) };
    const stop = startAutoSync({ outbox, adapter: server.adapter, resolve, intervalMs: 1_000, target });
    await vi.advanceTimersByTimeAsync(0);
    expect(server.calls).toHaveLength(0); // nothing queued yet
    outbox.enqueue("attempt", "a1");
    listeners.get("online")!();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.stored.has("attempt:a1")).toBe(true);
    outbox.enqueue("attempt", "a2");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.stored.has("attempt:a2")).toBe(true);
    stop();
    expect(listeners.has("online")).toBe(false);
  });
});

describe("the app's outbox (default storage)", () => {
  it("a device try written locally is what the adapter receives; after success the queue is empty for it", async () => {
    const r = appendAttempt(newAttempt({ childId: "C-014", itemId: "sync-1", word: "ปา" }, "2026-12-17T05:00:00.000Z"));
    if (!r.ok) throw new Error("not saved");
    expect(await flushOutbox()).toMatchObject({ status: "not-configured" });
    const server = fakeServer();
    await flushOutbox(server.adapter);
    expect(server.stored.get(`attempt:${r.record.id}`)).toEqual(attemptsTable().get(r.record.id));
    const again = fakeServer();
    await flushOutbox(again.adapter);
    expect(again.calls.flat().some((b) => b.key === `attempt:${r.record.id}`)).toBe(false);
  });
});
