import { describe, expect, it } from "vitest";
import { createAlertLog, isAlertRecord, openStepBacks, stepBacksOf, type AlertRecord } from "../../data/alerts";
import { createCollection } from "../../data/local/collection";
import { memoryStorage } from "../../data/local/kv";
import type { ClinicianAlert } from "../flow/types";
import { toStepBack } from "./alertSink";

/** Three "not yet" in a row in the lesson → a note the therapist can read in the dashboard. */
const alert = (over: Partial<ClinicianAlert> = {}): ClinicianAlert => ({ kind: "stepBack", childId: "C-014", source: "mock", itemId: "p-syl-uu", toItemId: "p-sound", reason: "notPassedInARow", streak: 3, at: "2026-12-17T08:00:00.000Z", ...over });
const open = (storage = memoryStorage()) => createAlertLog({ table: createCollection<AlertRecord>({ key: "t:alerts:v1", version: 1, storage, isItem: isAlertRecord }), now: () => new Date("2026-12-18T00:00:00.000Z") });
const BLAME = /ผิด|พลาด|ไม่ผ่าน|ล้มเหลว|วินิจฉัย|ผิดปกติ/;

describe("the lesson's step back → the alert log", () => {
  it("keeps the word, both rungs, the count, the lesson and the source, and survives a reload", () => {
    const s = memoryStorage();
    const r = open(s).raiseStepBack(toStepBack(alert(), { deviceId: "mock-demo", lessonId: "lesson-1" }));
    expect(r).toMatchObject({ ok: true, status: "added", alert: { kind: "step-back", source: "demo", deviceId: "mock-demo", detail: { fromStep: "พยางค์", toStep: "เสียงเดี่ยว", itemId: "p-syl-uu", toItemId: "p-sound", consecutiveFails: 3, sessionId: "lesson-1" } } });
    expect(open(s).list({ childId: "C-014", source: "demo" })).toHaveLength(1);
    expect(open(s).list({ childId: "C-014", source: "device" })).toHaveLength(0);
  });

  it("the same event is kept once; the same word later is a new one; demo and device are two", () => {
    const log = open();
    const raise = (a: ClinicianAlert) => log.raiseStepBack(toStepBack(a, { deviceId: "x", lessonId: null }));
    raise(alert());
    expect(raise(alert())).toMatchObject({ status: "duplicate" });
    expect(raise(alert({ source: "device" }))).toMatchObject({ status: "added", alert: { source: "device" } });
    expect(raise(alert({ at: "2026-12-17T08:05:00.000Z" }))).toMatchObject({ status: "added" });
  });

  it("says what happened, not what the child failed", () => {
    const r = open().raiseStepBack(toStepBack(alert(), { deviceId: "x", lessonId: null }));
    if (!r.ok) throw new Error(r.error);
    expect(r.alert.message).toContain("“ปู”");
    expect(r.alert.message).toContain("3 ครั้งติดกัน");
    expect(r.alert.message).toContain("เสียงเดี่ยว");
    expect(r.alert.message).not.toMatch(BLAME);
  });

  it("with no easier word it is still kept, and does not claim the child moved to one", () => {
    const r = open().raiseStepBack(toStepBack(alert({ itemId: "p-sound", toItemId: null }), { deviceId: "x", lessonId: null }));
    if (!r.ok) throw new Error(r.error);
    expect(r.alert.detail).toMatchObject({ fromStep: "เสียงเดี่ยว", toStep: null, toItemId: null });
    expect(r.alert.message).toContain("ฝึกคำเดิมต่อ");
    expect(r.alert.message).not.toMatch(BLAME);
  });
});

describe("what the dashboard shows", () => {
  it("one child's step backs, newest first; a seen one stays in the list but is no longer open", () => {
    const table = createCollection<AlertRecord>({ key: "t:alerts:v1", version: 1, storage: memoryStorage(), isItem: isAlertRecord });
    const log = createAlertLog({ table });
    const raise = (a: ClinicianAlert) => log.raiseStepBack(toStepBack(a, { deviceId: "x", lessonId: null }));
    const first = raise(alert());
    raise(alert({ at: "2026-12-17T08:05:00.000Z" }));
    raise(alert({ childId: "C-021" }));
    log.raiseDailyCheckFailed({ childId: "C-014", source: "demo", at: "2026-12-17T08:00:00.000Z", reason: "too-quiet" });
    expect(stepBacksOf(table.all(), "C-014").map((a) => a.at)).toEqual(["2026-12-17T08:05:00.000Z", "2026-12-17T08:00:00.000Z"]);
    if (first.ok) log.acknowledge(first.alert.id);
    expect(stepBacksOf(table.all(), "C-014")).toHaveLength(2);
    expect(openStepBacks(table.all(), "C-014").map((a) => a.at)).toEqual(["2026-12-17T08:05:00.000Z"]);
  });
});
