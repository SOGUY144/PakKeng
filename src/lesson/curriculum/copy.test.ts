import { describe, expect, it } from "vitest";
import { dailyProgress } from "./schedule";
import { ALL_CHILD_COPY, dailyGoalCopy, GUILT_PATTERN, weekPracticeCopy } from "./copy";

describe("streak copy never makes a child feel guilty for a missed day (brief 4.7)", () => {
  it("counts days practised this week, like the brief's example", () => {
    expect(weekPracticeCopy(3)).toBe("สัปดาห์นี้ฝึกแล้ว 3 วัน");
    expect(weekPracticeCopy(1)).toBe("สัปดาห์นี้ฝึกแล้ว 1 วัน");
    expect(weekPracticeCopy(7)).toContain("7 วัน");
  });

  it("zero days is an invitation, not a reproach", () => {
    expect(weekPracticeCopy(0)).toBe("สัปดาห์นี้มาฝึกด้วยกันนะ");
  });

  it("never mentions missing, losing, resetting or 'not practised', for any day count", () => {
    for (let d = -2; d <= 9; d++) expect(weekPracticeCopy(d), String(d)).not.toMatch(GUILT_PATTERN);
  });

  it("only ever counts up from what was done (no 'x of 7', no days left)", () => {
    for (let d = 0; d <= 7; d++) {
      expect(weekPracticeCopy(d)).not.toMatch(/\/|จาก 7|เหลือ|อีก/);
    }
  });

  it("odd inputs are clamped to 0..7 whole days", () => {
    expect(weekPracticeCopy(2.9)).toBe("สัปดาห์นี้ฝึกแล้ว 2 วัน");
    expect(weekPracticeCopy(-1)).toBe(weekPracticeCopy(0));
    expect(weekPracticeCopy(12)).toBe(weekPracticeCopy(7));
    expect(weekPracticeCopy(Number.NaN)).toBe(weekPracticeCopy(0));
  });

  it("the daily goal copy counts spoken attempts, never minutes or stars", () => {
    expect(dailyGoalCopy(dailyProgress(12, { spokenAttempts: 30 }))).toBe("วันนี้พูดแล้ว 12 ครั้ง");
    expect(dailyGoalCopy(dailyProgress(30, { spokenAttempts: 30 }))).toBe("วันนี้พูดครบ 30 ครั้งแล้ว");
    for (const n of [0, 5, 30, 60]) {
      const s = dailyGoalCopy(dailyProgress(n, { spokenAttempts: 30 }));
      expect(s).not.toMatch(/นาที|ดาว/);
      expect(s).not.toMatch(GUILT_PATTERN);
    }
  });

  it("all fixed child-facing copy is gentle: no ผิด, no guilt, no blowing", () => {
    expect(ALL_CHILD_COPY.length).toBeGreaterThan(0);
    for (const s of ALL_CHILD_COPY) {
      expect(s).not.toMatch(GUILT_PATTERN);
      expect(s).not.toMatch(/เป่า/);
    }
  });
});
