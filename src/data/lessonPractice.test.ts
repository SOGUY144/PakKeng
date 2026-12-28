import { describe, expect, it } from "vitest";
import { lastSevenDays, reviewStatus, weeklyBuckets } from "./analytics";
import { lessonTries } from "./lessonToday";
import type { NewAttempt } from "./attempts/types";
import type { Session } from "./schema";
import { createSeed } from "./seed";
import { attemptRecord, DEVICE, MOCK } from "./testkit";
import { practiceDaysThisWeek } from "./todayPath";
import { buildWeeklySummary } from "./weeklySummary";

/** A day with a usable try in the lesson "ครูพาพูด" is a practice day, on every screen that shows practice days. */

// Thursday 17 Dec 2026, 15:00 local time
const NOW = new Date(2026, 11, 17, 15, 0, 0);
const day = (d: number, h = 9) => new Date(2026, 11, d, h).toISOString();
let n = 0;
const tryOn = (d: number, over: Partial<NewAttempt> = {}) => {
  n += 1;
  return attemptRecord({ device: MOCK, sessionId: null, lessonId: "lesson-abc", stepId: null, startedAt: day(d, 10), attemptNo: n, ...over });
};
const template = createSeed(NOW).sessions[0];
const round = (d: number, over: Partial<Session> = {}): Session => {
  n += 1;
  return { ...template, id: `s${n}`, childId: "C-014", source: "demo", startedAt: day(d), ...over };
};
const week = (sessions: Session[], tries: ReturnType<typeof tryOn>[]) => practiceDaysThisWeek(sessions, NOW, "C-014", undefined, lessonTries(tries));
const bucket = (sessions: Session[], tries: ReturnType<typeof tryOn>[]) => weeklyBuckets(sessions, NOW, 8, undefined, lessonTries(tries, "C-014")).at(-1)!;

describe("lessonTries — the tries that count", () => {
  it("leaves out unusable signals, the weekly probe and tries outside the lesson", () => {
    const off = { usable: false, withinThreshold: null, passed: false };
    const ok = tryOn(17);
    expect(lessonTries([ok, tryOn(17, { pass: off, nasalance: null, issue: "quiet" }), tryOn(17, { probe: true }), tryOn(17, { lessonId: null })])).toEqual([ok]);
  });

  it("one child's when a child is named", () => {
    expect(lessonTries([tryOn(17), tryOn(17, { childId: "C-021" })], "C-021")).toHaveLength(1);
  });
});

describe("lesson days are practice days", () => {
  it("one lesson and no game is one day, on the child's screens and on the dashboard", () => {
    expect(week([], [tryOn(17)])).toBe(1);
    expect(bucket([], [tryOn(17)])).toMatchObject({ source: "demo", practiceDays: 1 });
  });

  it("a lesson and a game on the same day is one day", () => {
    expect(week([round(17), round(15)], [tryOn(17), tryOn(17)])).toBe(2);
    expect(bucket([round(17), round(15)], [tryOn(17), tryOn(17)]).practiceDays).toBe(2);
  });

  it("another child's lesson does not count", () => {
    expect(week([], [tryOn(17, { childId: "C-021" })])).toBe(0);
  });

  it("days of demo and device lessons are never added: the device's are shown", () => {
    const tries = [tryOn(15), tryOn(16), tryOn(17, { device: DEVICE })];
    expect(week([], tries)).toBe(1);
    expect(bucket([], tries)).toMatchObject({ source: "device", practiceDays: 1 });
    expect(practiceDaysThisWeek([], NOW, "C-014", "demo", lessonTries(tries))).toBe(2);
  });

  it("sample rounds never add to a real lesson day", () => {
    const sample = [round(14, { source: "sample" }), round(15, { source: "sample" })];
    expect(week(sample, [tryOn(17)])).toBe(1);
    expect(bucket(sample, [tryOn(17)])).toMatchObject({ source: "demo", practiceDays: 1, sessions: 0 });
  });

  it("a lesson adds no round, attempt, measured day or nasal value: the review rule sees the same data", () => {
    const rounds = [round(15), round(16)];
    const before = bucket(rounds, []);
    expect(bucket(rounds, [tryOn(17)])).toEqual({ ...before, practiceDays: before.practiceDays + 1 });
    const plan = createSeed(NOW).children[0].plan;
    expect(reviewStatus(weeklyBuckets(rounds, NOW, 8, undefined, lessonTries([tryOn(17)])), plan)).toEqual(reviewStatus(weeklyBuckets(rounds, NOW), plan));
  });

  it("the seven day marks agree with the number beside them", () => {
    const rounds = [round(15), round(9)];
    const tries = lessonTries([tryOn(17), tryOn(12), tryOn(10)]);
    const marks = lastSevenDays(rounds, NOW, "demo", tries);
    expect(marks).toHaveLength(7);
    expect(marks.at(-1)).toMatchObject({ practiced: true, today: true });
    expect(marks.filter((d) => d.practiced)).toHaveLength(3);
    expect(weeklyBuckets(rounds, NOW, 8, undefined, tries).at(-1)!.practiceDays).toBe(3);
    expect(lastSevenDays(rounds, NOW, null, tries).some((d) => d.practiced)).toBe(false);
  });

  it("the weekly summary counts a day of games too, so it agrees with the other screens", () => {
    const attempts = [tryOn(17), tryOn(16, { pass: { usable: false, withinThreshold: null, passed: false }, nasalance: null, issue: "quiet" })];
    const sessions = [round(15), round(17), round(14, { source: "device" }), round(14, { childId: "C-021" }), round(9)];
    const sum = (s?: Session[]) => buildWeeklySummary({ childId: "C-014", source: "demo", weekOf: NOW, attempts, alerts: [], sessions: s });
    expect(sum().practiceDays).toBe(1);
    expect(sum(sessions).practiceDays).toBe(2);
    expect(sum(sessions).practiceDays).toBe(week(sessions.filter((s) => s.source === "demo"), attempts));
    expect(sum(sessions).attempts.count).toBe(1);
  });
});
