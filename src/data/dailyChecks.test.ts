import { afterEach, describe, expect, it } from "vitest";
import { listAlerts } from "./alerts";
import { attemptDailyCheck, CheckLog, dailyCheckRecord, noteCheckGivenUp, recordDailyCheck } from "./dailyChecks";
import type { DailyCheckRecord } from "./schema";
import { clearDemoPlays, getDB, resetAllDemoData, saveCalibration } from "./store";

const ID = "C-014";
const AT = new Date(2026, 11, 17, 9, 0, 0);
const LATER = new Date(2026, 11, 17, 18, 0, 0);
const NEXT_DAY = new Date(2026, 11, 18, 9, 0, 0);
type R = Parameters<typeof dailyCheckRecord>[0];
const result = (over: Partial<R> = {}): R => ({ outcome: "ok", detail: null, humPct: 88.04, papaPct: 13.96, separationPts: 74.08, flagForClinician: false, ...over });
const rec = (over: Partial<R> = {}, source: "demo" | "device" = "device", at = AT): DailyCheckRecord => dailyCheckRecord(result(over), { source, at, deviceId: "pk-1" });
const refit = { outcome: "refit", detail: "separation-small", humPct: 48, papaPct: 44, separationPts: 4, flagForClinician: true } as const;

afterEach(() => resetAllDemoData());

describe("a check that is ready", () => {
  it("ticks today's mic step (calibrations[].at) and says honestly whether it was simulated", () => {
    recordDailyCheck(ID, rec());
    expect(getDB().calibrations[ID]).toEqual({ at: AT.toISOString(), simulated: false });
    recordDailyCheck("C-021", rec({}, "demo"));
    expect(getDB().calibrations["C-021"].simulated).toBe(true);
    expect(getDB().dailyChecks?.[ID]?.device).toMatchObject({ outcome: "ok", humPct: 88, papaPct: 14, separationPts: 74.1, deviceId: "pk-1", source: "device" });
  });

  it("keeps the earlier อาาา/มาาา values with the date they were really taken", () => {
    saveCalibration(ID, { at: "2026-12-01T02:00:00.000Z", aaNasal: 21, maNasal: 63, simulated: true });
    recordDailyCheck(ID, rec());
    recordDailyCheck(ID, rec({}, "device", LATER));
    expect(getDB().calibrations[ID]).toEqual({ at: LATER.toISOString(), simulated: false, aaNasal: 21, maNasal: 63, valuesAt: "2026-12-01T02:00:00.000Z" });
  });
});

describe("a check that is not ready", () => {
  it("is kept, but never ticks the mic step or touches the saved values", () => {
    recordDailyCheck(ID, rec(refit));
    expect(getDB().calibrations[ID]).toBeUndefined();
    expect(getDB().dailyChecks?.[ID]?.device?.outcome).toBe("refit");
  });

  it("no device = nothing was checked: it does not replace an earlier result", () => {
    recordDailyCheck(ID, rec());
    recordDailyCheck(ID, rec({ outcome: "noDevice", detail: "no-data", flagForClinician: true, humPct: undefined, papaPct: undefined, separationPts: undefined }, "device", LATER));
    expect(getDB().dailyChecks?.[ID]?.device?.outcome).toBe("ok");
  });

  it("giving up leaves one note for the clinician per day and source, with the reason", () => {
    noteCheckGivenUp(ID, rec(refit));
    noteCheckGivenUp(ID, rec(refit, "device", LATER));
    noteCheckGivenUp(ID, rec({ outcome: "tooQuiet", detail: "hum-quiet", flagForClinician: true }, "demo"));
    noteCheckGivenUp(ID, rec({}, "device", NEXT_DAY)); // ready: nothing to note
    const all = listAlerts({ childId: ID, kinds: ["daily-check-failed"] });
    expect(all).toHaveLength(2);
    expect(all.find((a) => a.source === "device")?.detail).toEqual({ reason: "not-separated", humNasalance: 48, papaNasalance: 44 });
    expect(all.find((a) => a.source === "demo")?.detail).toMatchObject({ reason: "too-quiet" });
  });
});

describe("CheckLog: a result belongs to the source that made it", () => {
  const demo = { source: "demo", at: AT, deviceId: "MOCK-0001" } as const;
  const device = { source: "device", at: LATER, deviceId: "pk-1" } as const;

  it("switching from demo to the real device while a result is on screen saves nothing as the device's", () => {
    const log = new CheckLog();
    const ok = result();
    log.finished(ID, ok, demo);
    log.finished(ID, ok, device);
    expect(getDB().dailyChecks?.[ID]).toEqual({ demo: expect.objectContaining({ source: "demo", at: AT.toISOString(), deviceId: "MOCK-0001" }) });
    expect(getDB().calibrations[ID]).toMatchObject({ simulated: true, at: AT.toISOString() });
  });

  it("the clinician's note also keeps the source of the result", () => {
    const log = new CheckLog();
    const r = result(refit);
    log.finished(ID, r, demo);
    log.finished(ID, r, device);
    log.givenUp(ID, r);
    log.givenUp(ID, r);
    expect(listAlerts({ childId: ID, kinds: ["daily-check-failed"] }).map((a) => a.source)).toEqual(["demo"]);
  });

  it("a new check on the device is saved as the device's", () => {
    const log = new CheckLog();
    log.finished(ID, result(), demo);
    log.finished(ID, result(), device);
    expect(Object.keys(getDB().dailyChecks?.[ID] ?? {}).sort()).toEqual(["demo", "device"]);
  });
});

describe("what a try of the lesson carries (daily_check)", () => {
  it("pass / fail / not-run come from today's check of the SAME source", () => {
    expect(attemptDailyCheck(getDB(), ID, "device", AT)).toBe("not-run");
    recordDailyCheck(ID, rec({}, "demo"));
    expect(attemptDailyCheck(getDB(), ID, "device", LATER)).toBe("not-run");
    expect(attemptDailyCheck(getDB(), ID, "demo", LATER)).toBe("pass");
    recordDailyCheck(ID, rec(refit));
    expect(attemptDailyCheck(getDB(), ID, "device", LATER)).toBe("fail");
    recordDailyCheck(ID, rec({}, "device", LATER));
    expect(attemptDailyCheck(getDB(), ID, "device", LATER)).toBe("pass");
    expect(attemptDailyCheck(getDB(), ID, "device", NEXT_DAY)).toBe("not-run");
  });
});

describe("clearing demo play", () => {
  it("removes demo checks and simulated calibrations, and keeps the device's", () => {
    recordDailyCheck(ID, rec());
    recordDailyCheck(ID, rec({}, "demo", LATER));
    recordDailyCheck("C-021", rec({}, "demo"));
    clearDemoPlays();
    expect(getDB().calibrations).toEqual({ [ID]: { at: AT.toISOString(), simulated: false } });
    expect(getDB().dailyChecks?.[ID]).toEqual({ device: expect.objectContaining({ outcome: "ok" }) });
    expect(getDB().dailyChecks?.["C-021"]?.demo).toBeUndefined();
  });
});
