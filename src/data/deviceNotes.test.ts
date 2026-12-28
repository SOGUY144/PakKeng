import { afterEach, describe, expect, it } from "vitest";
import { createAlertLog, deviceCheckText, deviceChecksOf, isAlertRecord, listAlerts, openDeviceChecks, openStepBacks, type AlertRecord } from "./alerts";
import { memoryStorage } from "./local/kv";
import { createCollection } from "./local/collection";
import { dailyCheckRecord, noteCheckGivenUp } from "./dailyChecks";
import { lastReady } from "./deviceReady";
import type { Calibration, DailyCheckRecord, DemoDB } from "./schema";
import { resetAllDemoData } from "./store";

const ID = "C-014";
const log = () => createAlertLog({ table: createCollection<AlertRecord>({ key: "t", version: 1, storage: memoryStorage(), isItem: isAlertRecord }) });

afterEach(() => resetAllDemoData());

describe("a failed device check on the dashboard", () => {
  it("is listed apart from the lesson's step backs, per child, newest first, until it is marked as seen", () => {
    const l = log();
    l.raiseStepBack({ childId: ID, source: "device", at: "2026-12-20T01:00:00Z", fromStep: "คำ", toStep: "พยางค์", consecutiveFails: 3 });
    const a = l.raiseDailyCheckFailed({ childId: ID, source: "device", at: "2026-12-18T01:00:00Z", reason: "no-signal" });
    l.raiseDailyCheckFailed({ childId: ID, source: "demo", at: "2026-12-19T01:00:00Z", reason: "too-quiet" });
    l.raiseDailyCheckFailed({ childId: "C-021", source: "device", at: "2026-12-19T01:00:00Z", reason: "too-quiet" });
    expect(openStepBacks(l.list(), ID)).toHaveLength(1);
    expect(openDeviceChecks(l.list(), ID).map((x) => x.source)).toEqual(["demo", "device"]);
    if (a.ok) l.acknowledge(a.alert.id);
    expect(openDeviceChecks(l.list(), ID).map((x) => x.source)).toEqual(["demo"]);
    expect(deviceChecksOf(l.list(), ID)).toHaveLength(2);
  });

  const text = (d: object) => deviceCheckText({ detail: { humNasalance: null, papaNasalance: null, ...d } } as AlertRecord);

  it("reads as a matter of the device or the signal, never as the child's result", () => {
    for (const reason of ["not-separated", "no-signal", "too-quiet", "other"]) {
      expect(text({ reason })).toMatch(/เครื่อง|สัญญาณ|ไมค์/);
      expect(text({ reason })).not.toMatch(/ไม่ผ่าน|ผิด|พลาด|เด็ก|น้อง/);
    }
  });

  it("shows the two values only when both were measured, and never a made-up 0", () => {
    expect(text({ reason: "not-separated", humNasalance: 48.4, papaNasalance: 44 })).toMatch(/มมม 48% · ปาปา 44%/);
    expect(text({ reason: "too-quiet" })).not.toMatch(/%/);
    expect(text({ reason: "too-quiet", humNasalance: 80 })).toMatch(/มมม 80% · ปาปา —/);
  });

  it("names the cause when it was kept, and says it is unknown on older records", () => {
    expect(text({ reason: "other", cause: "channel-dead" })).toMatch(/ไมค์ข้างหนึ่ง/);
    expect(text({ reason: "other", cause: "clipped" })).toMatch(/แรงเกิน/);
    expect(text({ reason: "other", cause: "room-too-loud" })).toMatch(/เสียงรอบข้าง/);
    expect(text({ reason: "other" })).toMatch(/ไม่ได้บันทึกสาเหตุ/);
    expect(text({ reason: "from-the-future" })).toMatch(/ไม่ได้บันทึกสาเหตุ/);
  });

  it("giving up keeps the cause the reason alone would lose", () => {
    const r = dailyCheckRecord({ outcome: "refit", detail: "channel-dead", humPct: undefined, papaPct: undefined, separationPts: undefined, flagForClinician: true }, { source: "device", at: new Date(2026, 11, 17, 9), deviceId: "pk-1" });
    noteCheckGivenUp(ID, r);
    expect(listAlerts({ childId: ID, kinds: ["daily-check-failed"] })[0].detail).toEqual({ reason: "other", cause: "channel-dead", humNasalance: null, papaNasalance: null });
  });
});

describe("when the device was last ready, and what says so", () => {
  const check = (source: "demo" | "device", at: string, outcome: DailyCheckRecord["outcome"] = "ok") => ({ at, source, outcome }) as DailyCheckRecord;
  const db = (cal?: Calibration, checks?: DemoDB["dailyChecks"] extends infer T ? (T extends Record<string, infer R> ? R : never) : never) =>
    ({ calibrations: cal ? { [ID]: cal } : {}, dailyChecks: checks ? { [ID]: checks } : undefined }) as unknown as DemoDB;

  it("is empty when nothing was ready", () => {
    expect(lastReady(db(), ID)).toEqual([]);
    expect(lastReady(db(undefined, { device: check("device", "2026-12-20T01:00:00Z", "refit") }), ID)).toEqual([]);
  });

  it("names the real device and the demo as they are", () => {
    expect(lastReady(db({ at: "2026-12-20T01:00:00Z", simulated: false }), ID)).toEqual([{ at: "2026-12-20T01:00:00Z", source: "device" }]);
    expect(lastReady(db({ at: "2026-12-20T01:00:00Z", simulated: true }), ID)).toEqual([{ at: "2026-12-20T01:00:00Z", source: "demo" }]);
  });

  it("a demo check never hides the device's: one line per source, newest first", () => {
    const d = db({ at: "2026-12-21T01:00:00Z", simulated: true }, { device: check("device", "2026-12-20T01:00:00Z"), demo: check("demo", "2026-12-21T01:00:00Z") });
    expect(lastReady(d, ID)).toEqual([
      { at: "2026-12-21T01:00:00Z", source: "demo" },
      { at: "2026-12-20T01:00:00Z", source: "device" },
    ]);
  });

  it("the old calibration screen marked every record as simulated: its source stays unknown", () => {
    const at = "2026-12-10T01:00:00Z";
    expect(lastReady(db({ at, simulated: true, aaNasal: 20, maNasal: 60 }), ID)).toEqual([{ at, source: "unknown" }]);
    // the same values carried along by a newer check: that check's own source is known
    expect(lastReady(db({ at: "2026-12-20T01:00:00Z", simulated: false, aaNasal: 20, maNasal: 60, valuesAt: at }), ID)).toEqual([{ at: "2026-12-20T01:00:00Z", source: "device" }]);
  });
});
