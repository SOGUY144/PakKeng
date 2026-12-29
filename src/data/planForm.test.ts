import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN, planToDraft } from "./plan";
import { lessonTotal, stepValue } from "./planForm";

describe("stepValue: the − / + buttons beside a number", () => {
  it("moves one at a time and stops at the limits", () => {
    expect(stepValue("8", 1, 3, 10)).toBe("9");
    expect(stepValue("8", -1, 3, 10)).toBe("7");
    expect(stepValue("10", 1, 3, 10)).toBe("10");
    expect(stepValue("3", -1, 3, 10)).toBe("3");
  });
  it("brings a typed value outside the limits back inside", () => {
    expect(stepValue("99", 1, 3, 10)).toBe("10");
    expect(stepValue("0", -1, 3, 10)).toBe("3");
  });
  it("starts from the lowest value when the field is empty or not a whole number", () => {
    expect(stepValue("", 1, 3, 10)).toBe("3");
    expect(stepValue("2.5", 1, 3, 10)).toBe("3");
  });
});

describe("lessonTotal: tries a day, from what is typed", () => {
  const draft = planToDraft({ ...DEFAULT_PLAN, updatedAt: "2026-12-29T00:00:00.000Z" });
  it("multiplies tries by sets", () => {
    expect(lessonTotal({ ...draft, lessonSetSize: "8", lessonSets: "3" })).toEqual({ setSize: 8, sets: 3, total: 24 });
  });
  it("says nothing while a number cannot be saved", () => {
    expect(lessonTotal({ ...draft, lessonSetSize: "", lessonSets: "3" })).toBeNull();
    expect(lessonTotal({ ...draft, lessonSetSize: "8", lessonSets: "9" })).toBeNull();
  });
});
