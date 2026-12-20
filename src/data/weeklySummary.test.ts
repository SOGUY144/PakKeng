import { describe, expect, it } from "vitest";
import type { AlertRecord } from "./alerts/types";
import { attemptRecord, MOCK, series } from "./testkit";
import { buildWeeklySummary, MAX_CLIPS, type ClipRef } from "./weeklySummary";

// the week of Mon 14 – Sun 20 Dec 2026 (local time)
const WEEK = new Date(2026, 11, 17, 12);
const at = (day: number, h = 10, m = 0) => new Date(2026, 11, day, h, m).toISOString();

const practice = [
  ...series(6, at(14), (i) => ({ itemId: "pa", pass: { usable: true, withinThreshold: i < 4, passed: i < 4 } }), (i) => ({ parentRating: i < 4 ? "same" : "different" })),
  ...series(4, at(16), () => ({ itemId: "ta" })),
  attemptRecord({ startedAt: at(16, 11), itemId: "ta", attemptNo: 9, nasalance: null, issue: "lost", pass: { usable: false, withinThreshold: null, passed: false } }),
];
const probe = series(5, at(19), (i) => ({ itemId: `probe-${i % 3}`, probe: true, cueShown: false, nasalance: 20 + i, pass: { usable: true, withinThreshold: i < 3, passed: i < 3 } }));
const otherWeek = series(3, at(9), () => ({ itemId: "pa" }));
const otherChild = series(3, at(15), () => ({ itemId: "pa", childId: "C-021" }));
const demo = series(7, at(15), () => ({ itemId: "pa", device: MOCK }));
const ALL = [...practice, ...probe, ...otherWeek, ...otherChild, ...demo];

const alert = (over: Partial<AlertRecord>): AlertRecord => ({
  id: `al-${over.at}`,
  childId: "C-014",
  kind: "step-back",
  source: "device",
  at: at(15),
  day: "2026-12-15",
  deviceId: null,
  detail: { fromStep: "word", toStep: "syl", itemId: "pa", consecutiveFails: 3, sessionId: null },
  message: "ถอยด่าน",
  acknowledgedAt: null,
  ...over,
});
const ALERTS = [alert({ at: at(15) }), alert({ at: at(18), kind: "daily-check-failed", day: "2026-12-18", detail: { reason: "not-separated", humNasalance: 30, papaNasalance: 29 } }), alert({ at: at(10) }), alert({ at: at(16), source: "demo" })];

const summary = (clips?: ClipRef[]) => buildWeeklySummary({ childId: "C-014", source: "device", weekOf: WEEK, attempts: ALL, alerts: ALERTS, dailyGoal: 2, clips });

describe("weekly summary of one child (one source, one week)", () => {
  it("headline is the weekly probe result: untrained words, no visual cue", () => {
    expect(summary().headline).toMatchObject({ kind: "probe", attempts: 5, usable: 5, passed: 3, passRate: 0.6, meanNasalance: 22, items: 3 });
    expect(summary().headline.text).toMatch(/ผ่าน 3\/5 ครั้ง \(60%\)/);
  });

  it("says plainly when there was no probe this week", () => {
    const s = buildWeeklySummary({ childId: "C-014", source: "device", weekOf: WEEK, attempts: practice, alerts: [] });
    expect(s.headline).toEqual({ kind: "no-probe", text: "สัปดาห์นี้ยังไม่มีรอบทดสอบ (คำที่ไม่ได้ฝึก ไม่มีภาพช่วย)" });
  });

  it("counts usable practice tries against the goal (tries per day × 7), per day too", () => {
    const s = summary();
    expect(s.attempts).toMatchObject({ count: 10, goalPerDay: 2, goalWeek: 14, ratio: 10 / 14 });
    expect(s.attempts.byDay).toHaveLength(7);
    expect(s.attempts.byDay.find((d) => d.day === "2026-12-14")?.count).toBe(6);
    expect(s.practiceDays).toBe(2);
    expect(buildWeeklySummary({ childId: "C-014", source: "device", weekOf: WEEK, attempts: ALL, alerts: [] }).attempts.goalWeek).toBeNull();
  });

  it("pass rate and parents' “เหมือนตัวอย่าง” rate", () => {
    const s = summary();
    expect(s.passRate).toEqual({ passed: 8, judged: 10, rate: 0.8 });
    expect(s.parentRating).toEqual({ rated: 6, same: 4, rate: 4 / 6 });
  });

  it("never mixes in demo tries, other weeks or other children", () => {
    const dem = buildWeeklySummary({ childId: "C-014", source: "demo", weekOf: WEEK, attempts: ALL, alerts: ALERTS });
    expect(dem.attempts.count).toBe(7);
    expect(dem.headline.kind).toBe("no-probe");
    expect(dem.alerts.map((a) => a.source)).toEqual(["demo"]);
  });

  it("lists the week's alerts (newest first) and the data-quality notes", () => {
    const s = summary();
    expect(s.alerts.map((a) => a.kind)).toEqual(["daily-check-failed", "step-back"]);
    expect(s.dataQuality).toEqual({ unusable: 1, checkFailedDays: ["2026-12-18"] });
  });

  it("shows at most 5 clips, only of this child's tries this week, no repeats — and counts what was left out", () => {
    const clip = (a: { id: string }, why?: string): ClipRef => ({ attemptId: a.id, audioRef: `clips/${a.id}.webm`, why });
    const offered = [...practice.slice(0, 7).map((a) => clip(a, "ไม่เหมือนตัวอย่าง")), clip(practice[0]), clip(otherWeek[0]), clip(otherChild[0]), { attemptId: practice[8].id, audioRef: "" }];
    const s = summary(offered);
    expect(s.clips).toHaveLength(MAX_CLIPS);
    expect(s.clips.map((c) => c.attemptId)).toEqual(practice.slice(0, 5).map((a) => a.id));
    expect(s.clipsLeftOut).toBe(offered.length - 5);
    expect(summary().clips).toEqual([]);
  });

  it("is small enough for a five-minute review: one headline, four numbers, alerts and ≤ 5 clips", () => {
    const s = summary();
    expect(Object.keys(s).sort()).toEqual(["alerts", "attempts", "childId", "clips", "clipsLeftOut", "dataQuality", "headline", "parentRating", "passRate", "practiceDays", "source", "weekEnd", "weekStart"]);
    expect(new Date(s.weekStart).getDay()).toBe(1);
  });
});
