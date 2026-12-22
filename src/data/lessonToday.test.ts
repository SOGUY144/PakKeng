import { describe, expect, it } from "vitest";
import { LESSON_DEFAULTS } from "../lesson/session/lessonSession";
import { lessonDay, lessonTriesToday } from "./lessonToday";
import { attemptRecord, DEVICE, MOCK } from "./testkit";
import type { NewAttempt } from "./attempts/types";

// Thursday 17 Dec 2026, 15:00 local time
const NOW = new Date(2026, 11, 17, 15, 0, 0);
const at = (h: number, m = 0, day = 17) => new Date(2026, 11, day, h, m).toISOString();
let n = 0;
/** One try of the lesson "ครูพาพูด" in demo mode, today; override anything. */
const tryAt = (startedAt: string, over: Partial<NewAttempt> = {}) => {
  n += 1;
  return attemptRecord({ device: MOCK, sessionId: null, lessonId: "lesson-abc", stepId: null, startedAt, attemptNo: n, ...over });
};
const count = (list: ReturnType<typeof tryAt>[], source: "demo" | "device" = "demo") => lessonTriesToday(list, { childId: "C-014", source, now: NOW });

describe("lessonTriesToday — the tries the lesson counts toward its sets", () => {
  it("nothing said yet is 0", () => {
    expect(count([])).toBe(0);
  });

  it("every usable try counts, whatever the result: pass, not yet, values only, no adult rating", () => {
    expect(
      count([
        tryAt(at(9)),
        tryAt(at(9, 1), { pass: { usable: true, withinThreshold: false, passed: false } }),
        tryAt(at(9, 2), { pass: { usable: true, withinThreshold: true, passed: false }, parentRating: null }),
        tryAt(at(9, 3), { pass: { usable: true, withinThreshold: true, passed: false }, parentRating: "different" }),
      ]),
    ).toBe(4);
  });

  it("an unusable signal (quiet, loud, lost) is never a try", () => {
    const off = { usable: false, withinThreshold: null, passed: false };
    expect(count([tryAt(at(9)), ...(["quiet", "loud", "lost", "channel"] as const).map((issue, i) => tryAt(at(9, i + 1), { nasalance: null, pass: off, issue }))])).toBe(1);
  });

  it("demo and real-device tries are never added together", () => {
    const list = [tryAt(at(9)), tryAt(at(9, 1)), tryAt(at(9, 2), { device: DEVICE })];
    expect(count(list, "demo")).toBe(2);
    expect(count(list, "device")).toBe(1);
  });

  it("only this child, and only today in local time", () => {
    expect(count([tryAt(at(0, 0)), tryAt(at(23, 59)), tryAt(at(23, 59, 16)), tryAt(at(0, 0, 18)), tryAt(at(9), { childId: "C-021" })])).toBe(2);
  });

  it("several visits to the lesson on one day add up", () => {
    expect(count([tryAt(at(9), { lessonId: "lesson-a" }), tryAt(at(14), { lessonId: "lesson-b" })])).toBe(2);
  });

  it("a game's tries and the weekly probe are not the lesson's", () => {
    expect(count([tryAt(at(9), { lessonId: null, sessionId: "d-frog-1" }), tryAt(at(9, 1), { probe: true })])).toBe(0);
  });
});

describe("lessonDay — 3 rows of 8 dots", () => {
  it("uses the lesson's own set size and sets a day", () => {
    const d = lessonDay(0);
    expect([d.sets.length, d.setSize, d.goal]).toEqual([LESSON_DEFAULTS.setsPerDay, LESSON_DEFAULTS.setSize, 24]);
  });

  it("0 tries: the first dot of the first row is next", () => {
    expect(lessonDay(0).sets).toEqual([
      { filled: 0, state: "now" },
      { filled: 0, state: "later" },
      { filled: 0, state: "later" },
    ]);
  });

  it("11 tries: one full row, 3 dots in the second (as in the D1 drawing)", () => {
    const d = lessonDay(11);
    expect(d.sets).toEqual([
      { filled: 8, state: "done" },
      { filled: 3, state: "now" },
      { filled: 0, state: "later" },
    ]);
    expect([d.spoken, d.complete]).toEqual([11, false]);
  });

  it("8 tries: the row is full and the next row is the one to play", () => {
    expect(lessonDay(8).sets.map((s) => s.state)).toEqual(["done", "now", "later"]);
  });

  it("24 tries complete the day; more (a set can overshoot) never shows 26 / 24", () => {
    for (const tries of [24, 26]) {
      const d = lessonDay(tries);
      expect(d.complete).toBe(true);
      expect(d.spoken).toBe(24);
      expect(d.sets.every((s) => s.state === "done" && s.filled === 8)).toBe(true);
    }
  });

  it("another set size and count work too (the therapist will set them later)", () => {
    const d = lessonDay(6, { setSize: 5, setsPerDay: 2 });
    expect(d.goal).toBe(10);
    expect(d.sets).toEqual([
      { filled: 5, state: "done" },
      { filled: 1, state: "now" },
    ]);
  });
});
