import { describe, expect, it } from "vitest";
import { createCollection } from "../local/collection";
import { memoryStorage } from "../local/kv";
import { outboxTable } from "../local/tables";
import { finishRound, roundId } from "../rounds";
import { clearDemoPlays, getDB, registerChild } from "../store";
import { DEVICE, MOCK, newAttempt } from "../testkit";
import { appendAttempt, attemptsByChild, attemptsForItem, attemptsInWeek, createAttemptLog, isAttemptRecord, listAttempts, localAttemptSink, rateAttempt, type AttemptRecord } from "./index";

const NOW = new Date("2026-12-20T03:00:00.000Z");
const KEY = "t:attempts:v1";
const table = (storage = memoryStorage()) => createCollection<AttemptRecord>({ key: KEY, version: 1, storage, isItem: isAttemptRecord });
const log = (t = table(), consent = false, onWrite?: (r: AttemptRecord) => void) => createAttemptLog({ table: t, audioAllowed: () => consent, now: () => NOW, onWrite });

describe("one record per try, every field", () => {
  it("keeps the three values, device, firmware, sequence range, source, cue, rating, pass flags and timestamps", () => {
    const r = log().append(newAttempt({ airflow: 0.42, parentRating: "same" }));
    expect(r.ok && r.status).toBe("added");
    if (!r.ok) return;
    expect(r.record).toEqual({
      id: r.record.id,
      childId: "C-014",
      source: "device",
      deviceId: "pk-esp32-01",
      fw: "0.4.2",
      sessionId: "d-runner-test",
      lessonId: "L1",
      stepId: "s1",
      itemId: "pa",
      word: "ปา",
      attemptNo: 1,
      startedAt: "2026-12-14T09:00:00.000Z",
      endedAt: "2026-12-14T09:00:01.500Z",
      recordedAt: NOW.toISOString(),
      nasalance: 22.5,
      nasalDb: -31.2,
      oralDb: -18.4,
      airflow: 0.42,
      seq: { first: 1200, last: 1230 },
      cueShown: true,
      cueSchedule: "every",
      parentRating: "same",
      ratedAt: NOW.toISOString(),
      pass: { usable: true, withinThreshold: true, passed: true },
      issue: null,
      probe: false,
      dailyCheck: null,
      audioRef: null,
    });
    expect(isAttemptRecord(r.record)).toBe(true);
  });

  it("no airflow sensor: the field is absent — never 0 — also after a save and reload", () => {
    const s = memoryStorage();
    const l = log(table(s));
    const a = l.append(newAttempt({ airflow: undefined }));
    const b = l.append(newAttempt({ attemptNo: 2, airflow: null }));
    expect(a.ok && "airflow" in a.record).toBe(false);
    expect(b.ok && "airflow" in b.record).toBe(false);
    const reloaded = table(s).all();
    expect(reloaded.map((x) => x.airflow)).toEqual([undefined, undefined]);
    expect(s.getItem(KEY)).not.toMatch(/airflow/);
    // a real reading of zero from a sensor is a value, and is kept
    const z = l.append(newAttempt({ attemptNo: 3, airflow: 0 }));
    expect(z.ok && z.record.airflow).toBe(0);
  });

  it("a demo try is labelled demo with the mock device; a sample record needs no device", () => {
    const l = log();
    const d = l.append(newAttempt({ device: MOCK }));
    expect(d.ok && [d.record.source, d.record.deviceId]).toEqual(["demo", "mock-browser"]);
    const s = l.append(newAttempt({ device: undefined, source: "sample" }));
    expect(s.ok && [s.record.source, s.record.deviceId]).toEqual(["sample", null]);
  });
});

describe("idempotent ids", () => {
  it("saving the same try twice keeps one record and reports the duplicate", () => {
    const t = table();
    const l = log(t);
    const first = l.append(newAttempt());
    const again = l.append(newAttempt({ nasalance: 99 }));
    expect(again.ok && again.status).toBe("duplicate");
    expect(t.all()).toHaveLength(1);
    expect(first.ok && again.ok && again.record).toEqual(first.ok && first.record);
  });

  it("the id comes from child, source, start time, item and try number — or from the caller", () => {
    const l = log();
    const a = l.append(newAttempt());
    const b = l.append(newAttempt({ attemptNo: 2 }));
    const c = l.append(newAttempt({ device: MOCK }));
    const d = l.append(newAttempt({ id: "lesson-7-try-1" }));
    const ids = [a, b, c, d].map((x) => (x.ok ? x.record.id : ""));
    expect(new Set(ids).size).toBe(4);
    expect(ids[3]).toBe("lesson-7-try-1");
  });

  it("only new or changed records reach onWrite (what queues them for sync)", () => {
    const written: string[] = [];
    const l = log(table(), false, (r) => written.push(`${r.id}:${r.parentRating}`));
    const a = l.append(newAttempt());
    l.append(newAttempt());
    if (!a.ok) throw new Error();
    l.rate(a.record.id, "different");
    l.rate(a.record.id, "different");
    expect(written).toEqual([`${a.record.id}:null`, `${a.record.id}:different`]);
  });
});

describe("validation — nothing half-written", () => {
  it.each([
    ["no device for a demo/device try", { device: undefined }],
    ["source does not match the device", { source: "demo" as const }],
    ["passed although the signal was not usable", { pass: { usable: false, withinThreshold: null, passed: true } }],
    ["nasalance above 100", { nasalance: 120 }],
    ["level above 0 dBFS", { oralDb: 3 }],
    ["negative airflow", { airflow: -1 }],
    ["ends before it starts", { endedAt: "2026-12-14T08:59:00.000Z" }],
    ["try number 0", { attemptNo: 0 }],
    ["sequence range backwards", { seq: { first: 10, last: 2 } }],
    ["unknown cue schedule", { cueSchedule: "sometimes" as never }],
  ])("refuses: %s", (_, over) => {
    const t = table();
    const r = log(t).append(newAttempt(over));
    expect(r.ok).toBe(false);
    expect(t.all()).toHaveLength(0);
  });

  it("an unusable try is kept with its reason and no nasalance", () => {
    const r = log().append(newAttempt({ nasalance: null, issue: "quiet", pass: { usable: false, withinThreshold: null, passed: false } }));
    expect(r.ok && [r.record.issue, r.record.nasalance]).toEqual(["quiet", null]);
  });
});

describe("audio only with recorded consent", () => {
  it("drops an audio reference when the child has no recorded consent, and says so", () => {
    const r = log(table(), false).append(newAttempt({ audioRef: "clips/abc.webm" }));
    expect(r.ok && r.record.audioRef).toBeNull();
    expect(r.ok && r.warnings.join(" ")).toMatch(/ใบยินยอม/);
  });

  it("keeps it when consent is recorded", () => {
    const r = log(table(), true).append(newAttempt({ audioRef: "clips/abc.webm" }));
    expect(r.ok && r.record.audioRef).toBe("clips/abc.webm");
  });
});

describe("lists by child, week and item", () => {
  const l = log();
  l.append(newAttempt({ itemId: "pa", word: "ปา" }, "2026-12-14T02:00:00.000Z")); // Mon 14 Dec (local +7: 09:00)
  l.append(newAttempt({ itemId: "ta", word: "ตา" }, "2026-12-16T02:00:00.000Z"));
  l.append(newAttempt({ itemId: "pa", word: "ปา", attemptNo: 2 }, "2026-12-15T02:00:00.000Z"));
  l.append(newAttempt({ itemId: "pa", word: "ปา" }, "2026-12-08T02:00:00.000Z")); // the week before
  l.append(newAttempt({ itemId: "pa", word: "ปา", childId: "C-021" }, "2026-12-14T03:00:00.000Z"));
  l.append(newAttempt({ itemId: "pa", word: "ปา", device: MOCK }, "2026-12-14T04:00:00.000Z"));

  it("by child, oldest first, optionally one source", () => {
    expect(l.list({ childId: "C-014" }).map((a) => a.startedAt.slice(0, 10))).toEqual(["2026-12-08", "2026-12-14", "2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(l.list({ childId: "C-014", source: "device" })).toHaveLength(4);
    expect(l.list({ childId: "C-014", source: "demo" })).toHaveLength(1);
  });

  it("by week (Monday to Sunday, local time)", () => {
    const wk = l.list({ childId: "C-014", source: "device", weekOf: new Date(2026, 11, 17) });
    expect(wk.map((a) => a.itemId)).toEqual(["pa", "pa", "ta"]);
  });

  it("by item", () => {
    expect(l.list({ childId: "C-014", itemId: "ta" })).toHaveLength(1);
    expect(l.list({ childId: "C-014", itemId: "pa", source: "device" })).toHaveLength(3);
  });
});

describe("the app's attempt log (default storage)", () => {
  it("appendAttempt / lists / rate through the public API; a device try is queued for sync, a demo try is not", () => {
    const at = "2026-12-14T05:00:00.000Z";
    const dev = appendAttempt(newAttempt({ childId: "C-009", itemId: "pu", word: "ปู" }, at));
    const demo = appendAttempt(newAttempt({ childId: "C-009", itemId: "pu", word: "ปู", device: MOCK }, at));
    if (!dev.ok || !demo.ok) throw new Error("not saved");
    expect(attemptsByChild("C-009")).toHaveLength(2);
    expect(attemptsInWeek("C-009", new Date(at), "device")).toHaveLength(1);
    expect(attemptsForItem("C-009", "pu", "demo")).toHaveLength(1);
    expect(listAttempts({ childId: "C-009", source: "device" })[0].id).toBe(dev.record.id);
    expect(outboxTable().get(`attempt:${dev.record.id}`)).toBeDefined();
    expect(outboxTable().get(`attempt:${demo.record.id}`)).toBeUndefined();
    expect(rateAttempt(dev.record.id, "same")?.parentRating).toBe("same");
    expect(localAttemptSink.rate(dev.record.id, null)?.parentRating).toBeNull();
  });

  it("is additive to round saving: a round is still saved as before and its tries point to it", () => {
    const child = getDB().children[0];
    const startedAt = "2026-12-15T02:00:00.000Z";
    const before = getDB().sessions.length;
    const s = finishRound({ child, game: "runner", startedAt, practiceMs: 60_000, attempts: [{ meanNasal: 20, passed: true, durationMs: 500 }], stars: 1, source: "device" });
    expect(getDB().sessions).toHaveLength(before + 1);
    const a = localAttemptSink.append(newAttempt({ childId: child.id, sessionId: s.id }, startedAt));
    expect(a.ok && a.record.sessionId).toBe(roundId("runner", startedAt));
    // no device passed (as all screens do today) → the round has no device fields at all
    expect("deviceId" in s).toBe(false);
    const withDevice = finishRound({ child, game: "runner", startedAt: "2026-12-15T03:00:00.000Z", practiceMs: 1_000, attempts: [], stars: 0, source: "device", device: DEVICE });
    expect([withDevice.deviceId, withDevice.fw]).toEqual(["pk-esp32-01", "0.4.2"]);
  });

  it("audio consent comes from the child's registration", () => {
    registerChild({ code: "PK-AUD-1", vp: { closure: "unknown", method: "unknown" }, fistula: "unknown", goals: ["ทดสอบ"], consent: { audio: "granted", recordedAt: "2026-12-01" } });
    const ok = appendAttempt(newAttempt({ childId: "PK-AUD-1", audioRef: "clips/1.webm" }));
    const no = appendAttempt(newAttempt({ childId: "C-021", audioRef: "clips/2.webm" }));
    expect(ok.ok && ok.record.audioRef).toBe("clips/1.webm");
    expect(no.ok && no.record.audioRef).toBeNull();
  });

  it("“ลบรอบที่เล่นในเดโม” also removes the demo tries; device tries stay", () => {
    appendAttempt(newAttempt({ childId: "C-021", device: MOCK, itemId: "ka", word: "กา" }, "2026-12-16T05:00:00.000Z"));
    appendAttempt(newAttempt({ childId: "C-021", device: DEVICE, itemId: "ka", word: "กา" }, "2026-12-16T05:00:00.000Z"));
    clearDemoPlays();
    expect(listAttempts({ source: "demo" })).toHaveLength(0);
    expect(attemptsForItem("C-021", "ka")).toHaveLength(1);
  });
});
