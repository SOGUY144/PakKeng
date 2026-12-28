import { describe, expect, it } from "vitest";
import { createCollection } from "../local/collection";
import { memoryStorage } from "../local/kv";
import { outboxTable } from "../local/tables";
import { clearDemoPlays } from "../store";
import { acknowledgeAlert, createAlertLog, isAlertRecord, listAlerts, raiseDailyCheckFailed, raiseStepBack, type AlertRecord } from "./index";

const NOW = new Date("2026-12-20T03:00:00.000Z");
const KEY = "t:alerts:v1";
const open = (storage = memoryStorage()) => createAlertLog({ table: createCollection<AlertRecord>({ key: KEY, version: 1, storage, isItem: isAlertRecord }), now: () => NOW });

const stepBack = { childId: "C-014", source: "device" as const, at: "2026-12-15T02:10:00.000Z", deviceId: "pk-esp32-01", fromStep: "word", toStep: "syllable", itemId: "pla", consecutiveFails: 3, sessionId: "d-runner-x" };

describe("step-back alerts", () => {
  it("are stored with what happened, in Thai for the therapist, and survive a reload", () => {
    const s = memoryStorage();
    const r = open(s).raiseStepBack(stepBack);
    expect(r.ok && r.status).toBe("added");
    if (!r.ok) return;
    expect(r.alert).toMatchObject({ kind: "step-back", childId: "C-014", source: "device", day: "2026-12-15", deviceId: "pk-esp32-01", acknowledgedAt: null, detail: { fromStep: "word", toStep: "syllable", itemId: "pla", consecutiveFails: 3, sessionId: "d-runner-x" } });
    expect(r.alert.message).toMatch(/คำ “pla” \(ขั้นword\).*3 ครั้งติดกัน.*ขั้นsyllable/);
    expect(open(s).list()).toHaveLength(1);
  });

  it("the same event raised twice is stored once", () => {
    const log = open();
    log.raiseStepBack(stepBack);
    expect(log.raiseStepBack(stepBack)).toMatchObject({ ok: true, status: "duplicate" });
    log.raiseStepBack({ ...stepBack, eventId: "evt-1" });
    expect(log.raiseStepBack({ ...stepBack, eventId: "evt-1", at: "2026-12-15T02:11:00.000Z" })).toMatchObject({ status: "duplicate" });
    expect(log.list()).toHaveLength(2);
  });

  it("refuses an alert without child, time or steps", () => {
    expect(open().raiseStepBack({ ...stepBack, at: "not a time" }).ok).toBe(false);
    expect(open().raiseStepBack({ ...stepBack, fromStep: "" }).ok).toBe(false);
    expect(open().raiseStepBack({ ...stepBack, toStep: "" }).ok).toBe(false);
  });
});

describe("daily-check-failed alerts", () => {
  const check = { childId: "C-014", source: "device" as const, at: "2026-12-16T01:00:00.000Z", reason: "not-separated" as const, humNasalance: 31, papaNasalance: 28 };

  it("one per child, source and day; the next day is a new one", () => {
    const log = open();
    expect(log.raiseDailyCheckFailed(check)).toMatchObject({ ok: true, status: "added", alert: { kind: "daily-check-failed", day: "2026-12-16", detail: { reason: "not-separated", humNasalance: 31, papaNasalance: 28 } } });
    expect(log.raiseDailyCheckFailed({ ...check, at: "2026-12-16T05:00:00.000Z" })).toMatchObject({ status: "duplicate" });
    expect(log.raiseDailyCheckFailed({ ...check, source: "demo" })).toMatchObject({ status: "added" });
    expect(log.raiseDailyCheckFailed({ ...check, at: "2026-12-17T01:00:00.000Z" })).toMatchObject({ status: "added" });
    expect(log.list({ childId: "C-014", kinds: ["daily-check-failed"], source: "device" })).toHaveLength(2);
  });

  it("the message tells the therapist what to check, with the two values", () => {
    const r = open().raiseDailyCheckFailed(check);
    expect(r.ok && r.alert.message).toMatch(/มมม 31% · ปาปา 28%/);
    expect(r.ok && r.alert.message).toMatch(/ใส่เครื่องใหม่/);
  });
});

describe("listing for the dashboard", () => {
  const log = open();
  log.raiseStepBack(stepBack);
  log.raiseStepBack({ ...stepBack, at: "2026-12-18T02:00:00.000Z", source: "demo" });
  log.raiseDailyCheckFailed({ childId: "C-021", source: "device", at: "2026-12-17T01:00:00.000Z", reason: "no-signal" });

  it("newest first, filtered by child, kind, source and time", () => {
    expect(log.list().map((a) => a.at)).toEqual(["2026-12-18T02:00:00.000Z", "2026-12-17T01:00:00.000Z", "2026-12-15T02:10:00.000Z"]);
    expect(log.list({ childId: "C-014", source: "device" })).toHaveLength(1);
    expect(log.list({ kinds: ["step-back"] })).toHaveLength(2);
    expect(log.list({ from: new Date("2026-12-16T00:00:00.000Z"), to: new Date("2026-12-18T00:00:00.000Z") })).toHaveLength(1);
  });

  it("acknowledging keeps the alert and only marks it", () => {
    const id = log.list({ childId: "C-021" })[0].id;
    expect(log.acknowledge(id)?.acknowledgedAt).toBe(NOW.toISOString());
    expect(log.list({ unacknowledgedOnly: true })).toHaveLength(2);
    expect(log.list()).toHaveLength(3);
  });
});

describe("the app's alerts (default storage)", () => {
  it("device alerts are queued for sync; demo alerts are removed with the demo plays", () => {
    const dev = raiseStepBack({ ...stepBack, childId: "C-009" });
    const demo = raiseDailyCheckFailed({ childId: "C-009", source: "demo", at: "2026-12-16T01:00:00.000Z", reason: "too-quiet" });
    if (!dev.ok || !demo.ok) throw new Error();
    expect(outboxTable().get(`alert:${dev.alert.id}`)).toBeDefined();
    expect(outboxTable().get(`alert:${demo.alert.id}`)).toBeUndefined();
    expect(acknowledgeAlert(dev.alert.id)?.acknowledgedAt).not.toBeNull();
    clearDemoPlays();
    expect(listAlerts({ childId: "C-009" }).map((a) => a.source)).toEqual(["device"]);
  });
});
