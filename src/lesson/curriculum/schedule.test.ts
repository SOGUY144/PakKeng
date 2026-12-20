import { describe, expect, it } from "vitest";
import {
  CUE_FADE_ORDER,
  CUE_MODE_LABEL,
  cueForAttempt,
  DAILY_GOAL_LIMITS,
  dailyProgress,
  DEFAULT_DAILY_GOAL,
  fadeCue,
  planSet,
  restoreCue,
  SET_RULES,
  SET_SIZE_LIMITS,
  validateDailyGoal,
  validateSetSize,
  type CueMode,
} from "./schedule";

describe("daily goal = number of spoken attempts, set by the therapist (not stars, not minutes)", () => {
  it("the goal is a count of attempts and nothing else", () => {
    expect(Object.keys(DEFAULT_DAILY_GOAL)).toEqual(["spokenAttempts"]);
    expect(DEFAULT_DAILY_GOAL.spokenAttempts).toBe(DAILY_GOAL_LIMITS.default);
  });

  it("progress counts spoken attempts toward the goal", () => {
    expect(dailyProgress(12, { spokenAttempts: 30 })).toEqual({ done: 12, goal: 30, remaining: 18, complete: false, fraction: 0.4 });
    expect(dailyProgress(30, { spokenAttempts: 30 })).toMatchObject({ remaining: 0, complete: true, fraction: 1 });
    expect(dailyProgress(45, { spokenAttempts: 30 })).toMatchObject({ done: 45, remaining: 0, complete: true, fraction: 1 });
    expect(dailyProgress(-3, { spokenAttempts: 30 })).toMatchObject({ done: 0, remaining: 30 });
    expect(dailyProgress(2.7, { spokenAttempts: 30 }).done).toBe(2);
  });

  it("the therapist's value is validated with a Thai message", () => {
    expect(validateDailyGoal("40")).toEqual({ ok: true, goal: { spokenAttempts: 40 } });
    expect(validateDailyGoal(" 5 ")).toEqual({ ok: true, goal: { spokenAttempts: 5 } });
    for (const bad of ["", "abc", "4", "201", "12.5", "-10"]) {
      const r = validateDailyGoal(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toContain("ครั้ง");
    }
  });

  it("set size is validated too", () => {
    expect(validateSetSize("5")).toEqual({ ok: true, value: 5 });
    expect(validateSetSize(String(SET_SIZE_LIMITS.max + 1)).ok).toBe(false);
    expect(validateSetSize(String(SET_SIZE_LIMITS.min - 1)).ok).toBe(false);
  });
});

describe("reward only after a full set; no animation between attempts", () => {
  it("exposes the two rules as flags", () => {
    expect(SET_RULES).toEqual({ rewardAfterSet: true, animationBetweenAttempts: false });
  });

  it("planSet puts the reward on the last attempt of the set only, and never an animation", () => {
    for (const size of [3, 5, 8, 20]) {
      const steps = planSet({ setSize: size, cueMode: "every" });
      expect(steps).toHaveLength(size);
      expect(steps.filter((s) => s.reward).map((s) => s.inSet)).toEqual([size - 1]);
      expect(steps.every((s) => s.animation === false)).toBe(true);
    }
  });

  it("rejects a zero or non-whole set size (the dashboard limits are in validateSetSize)", () => {
    expect(() => planSet({ setSize: 0, cueMode: "every" })).toThrow();
    expect(() => planSet({ setSize: 2.5, cueMode: "every" })).toThrow();
  });
});

describe("cue fading: every attempt → 50% → summary every 5 → none (deterministic)", () => {
  const live = (mode: CueMode, n: number) => Array.from({ length: n }, (_, i) => cueForAttempt(mode, i).liveFeedback);
  const summaries = (mode: CueMode, n: number, last = false) =>
    Array.from({ length: n }, (_, i) => cueForAttempt(mode, i, { isLast: last && i === n - 1 }).summary).filter((s) => s !== null);

  it("the fading order and Thai labels for the therapist", () => {
    expect(CUE_FADE_ORDER).toEqual(["every", "half", "summary5", "none"]);
    for (const m of CUE_FADE_ORDER) expect(CUE_MODE_LABEL[m]).toMatch(/[ก-๙]/);
  });

  it("every: live picture on every attempt, no summary", () => {
    expect(live("every", 7)).toEqual([true, true, true, true, true, true, true]);
    expect(summaries("every", 7)).toEqual([]);
  });

  it("half: exactly every other attempt, starting with the first (50%)", () => {
    expect(live("half", 6)).toEqual([true, false, true, false, true, false]);
    expect(live("half", 100).filter(Boolean)).toHaveLength(50);
  });

  it("summary5: no live picture, a summary of the last 5 after attempts 5, 10, …", () => {
    expect(live("summary5", 12).some(Boolean)).toBe(false);
    expect(summaries("summary5", 12)).toEqual([
      { from: 0, count: 5 },
      { from: 5, count: 5 },
    ]);
  });

  it("summary5: the session's last attempt flushes the remainder", () => {
    expect(summaries("summary5", 12, true)).toEqual([
      { from: 0, count: 5 },
      { from: 5, count: 5 },
      { from: 10, count: 2 },
    ]);
    expect(summaries("summary5", 10, true)).toEqual([
      { from: 0, count: 5 },
      { from: 5, count: 5 },
    ]);
  });

  it("none: no live picture and no summary", () => {
    expect(live("none", 10).some(Boolean)).toBe(false);
    expect(summaries("none", 10, true)).toEqual([]);
  });

  it("is deterministic: same mode and index → same cue", () => {
    for (const m of CUE_FADE_ORDER) for (let i = 0; i < 20; i++) expect(cueForAttempt(m, i)).toEqual(cueForAttempt(m, i));
  });

  it("the therapist steps the schedule one way or the other; ends stay put", () => {
    expect(fadeCue("every")).toBe("half");
    expect(fadeCue("half")).toBe("summary5");
    expect(fadeCue("summary5")).toBe("none");
    expect(fadeCue("none")).toBe("none");
    expect(restoreCue("none")).toBe("summary5");
    expect(restoreCue("every")).toBe("every");
  });

  it("planSet continues the session count across sets (half alternates across the set boundary)", () => {
    const first = planSet({ setSize: 5, cueMode: "half" });
    const second = planSet({ setSize: 5, cueMode: "half", startIndex: 5 });
    expect(first.map((s) => s.liveFeedback)).toEqual([true, false, true, false, true]);
    expect(second.map((s) => s.liveFeedback)).toEqual([false, true, false, true, false]);
    expect(second.map((s) => s.index)).toEqual([5, 6, 7, 8, 9]);
  });

  it("planSet with summary5 and a set of 5 shows the summary right before the reward", () => {
    const steps = planSet({ setSize: 5, cueMode: "summary5" });
    expect(steps[4]).toMatchObject({ summary: { from: 0, count: 5 }, reward: true, liveFeedback: false });
    expect(steps.slice(0, 4).every((s) => s.summary === null)).toBe(true);
  });

  it("planSet can end the session (flushes a partial summary on the last step)", () => {
    const steps = planSet({ setSize: 3, cueMode: "summary5", startIndex: 5, endsSession: true });
    expect(steps[2].summary).toEqual({ from: 5, count: 3 });
  });
});
