import { alertsTable, attemptsTable, defaultOutbox, monthlyPlansTable, outboxTable } from "../local/tables";
import { getDB } from "../store";
import { startAutoSync, type FlushReport } from "./outbox";
import { NoopAdapter, type SyncAdapter, type SyncKind } from "./types";

export * from "./types";
export { backoffMs, createOutbox, DEFAULT_BACKOFF, startAutoSync, type BackoffOptions, type FlushReport, type FlushStatus, type Outbox } from "./outbox";

/** Read a queued record from this device's storage at send time (undefined = it was deleted, nothing to send). */
export function resolveLocalRecord(kind: SyncKind, id: string): unknown {
  switch (kind) {
    case "attempt":
      return attemptsTable().get(id);
    case "alert":
      return alertsTable().get(id);
    case "monthly-plan":
      return monthlyPlansTable().get(id);
    case "session":
      return getDB().sessions.find((s) => s.id === id);
    case "child": {
      const c = getDB().children.find((x) => x.id === id);
      // a child is sent as its code, plan and registration only (the nickname is a placeholder and stays local)
      return c ? { id: c.id, plan: c.plan, registration: c.registration ?? null } : undefined;
    }
  }
}

/** Try to send what is due now (with the NoopAdapter: nothing is sent and nothing is lost). */
export function flushOutbox(adapter: SyncAdapter = NoopAdapter): Promise<FlushReport> {
  return defaultOutbox().flush(adapter, resolveLocalRecord);
}

/** Start background sync for the app (call once at start-up when a backend exists). */
export function startDeviceSync(adapter: SyncAdapter = NoopAdapter, onReport?: (r: FlushReport) => void): () => void {
  return startAutoSync({ outbox: defaultOutbox(), adapter, resolve: resolveLocalRecord, onReport });
}

/** For a "waiting to sync" badge: how many records are queued / stuck, and whether the queue itself is saved. */
export function syncStatus(): { pending: number; stuck: number; persisted: boolean } {
  const items = outboxTable().all();
  return { pending: items.filter((i) => i.state === "pending").length, stuck: items.filter((i) => i.state === "stuck").length, persisted: outboxTable().status().persisted };
}
