import { isAlertRecord, type AlertRecord } from "../alerts/types";
import { isAttemptRecord, type AttemptRecord } from "../attempts/types";
import { isMonthlyPlan, type MonthlyPlan } from "../plans/types";
import { createOutbox } from "../sync/outbox";
import { isOutboxItem, type OutboxItem } from "../sync/types";
import { createCollection, lazyCollection } from "./collection";
import { browserStorage } from "./kv";

/**
 * The tables added in schema v2, each under its own key (so a busy table — attempts — is written without rewriting
 * the core data, and one unreadable table never takes the others down). Created on first use, on the browser's
 * localStorage (in memory when there is none). Each starts at its own envelope version 1.
 */
export const TABLE_KEYS = {
  attempts: "nasal-trainer-demo:attempts:v1",
  alerts: "nasal-trainer-demo:alerts:v1",
  monthlyPlans: "nasal-trainer-demo:monthly-plans:v1",
  outbox: "nasal-trainer-demo:outbox:v1",
} as const;

export const attemptsTable = lazyCollection<AttemptRecord>(() => createCollection({ key: TABLE_KEYS.attempts, version: 1, storage: browserStorage(), isItem: isAttemptRecord }));
export const alertsTable = lazyCollection<AlertRecord>(() => createCollection({ key: TABLE_KEYS.alerts, version: 1, storage: browserStorage(), isItem: isAlertRecord }));
export const monthlyPlansTable = lazyCollection<MonthlyPlan>(() => createCollection({ key: TABLE_KEYS.monthlyPlans, version: 1, storage: browserStorage(), isItem: isMonthlyPlan }));
export const outboxTable = lazyCollection<OutboxItem>(() => createCollection({ key: TABLE_KEYS.outbox, version: 1, storage: browserStorage(), isItem: isOutboxItem }));

let outbox: ReturnType<typeof createOutbox> | null = null;
/** The device's sync outbox (references to records waiting to be sent). */
export function defaultOutbox(): ReturnType<typeof createOutbox> {
  if (!outbox) outbox = createOutbox({ table: outboxTable() });
  return outbox;
}
