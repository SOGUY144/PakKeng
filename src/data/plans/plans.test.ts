import { describe, expect, it } from "vitest";
import type { AlertRecord } from "../alerts/types";
import { appendAttempt, rateAttempt } from "../attempts";
import type { AttemptRecord } from "../attempts/types";
import { MOCK, newAttempt, series } from "../testkit";
import { applyDecision, evaluateAdvance, monthlyPlanFor, newMonthlyPlan, PROTOTYPE_ADVANCE_RULE, runAdvanceCheck, saveMonthlyPlan, validateMonthlyPlan, type MonthlyPlan } from "./index";

const CREATED = new Date("2026-12-01T01:00:00.000Z");
const NOW = new Date("2026-12-20T03:00:00.000Z");
const STEPS = [
  { id: "syl", label: "พยางค์ ปา ตา", level: "syllable" as const, itemIds: ["pa", "ta"] },
  { id: "word", label: "คำ ปลา ตาก", level: "word" as const, itemIds: ["pla", "tak"] },
  { id: "sent", label: "ประโยคสั้น", level: "sentence" as const, itemIds: ["s1"] },
];
const plan = (over: Partial<MonthlyPlan> = {}): MonthlyPlan => ({ ...newMonthlyPlan({ childId: "C-014", month: "2026-12", steps: STEPS, dailyAttemptGoal: 30 }, CREATED), ...over });

/**
 * 20 tries of the first step: `pass` of them passed, the first `rated` rated, `same` of those "เหมือนตัวอย่าง".
 * Tries alternate between the two items of the step.
 */
function tries(pass: number, rated: number, same: number, start = "2026-12-10T02:00:00.000Z", n = 20): AttemptRecord[] {
  return series(
    n,
    start,
    (i) => ({ itemId: i % 2 ? "ta" : "pa", word: i % 2 ? "ตา" : "ปา", pass: { usable: true, withinThreshold: i < pass, passed: i < pass } }),
    (i) => ({ parentRating: i < rated ? (i < same ? "same" : "different") : null }),
  );
}

const stepBackAt = (at: string, source: "device" | "demo" = "device"): AlertRecord => ({
  id: `al-${at}`,
  childId: "C-014",
  kind: "step-back",
  source,
  at,
  day: at.slice(0, 10),
  deviceId: null,
  detail: { fromStep: "word", toStep: "syl", itemId: "pa", consecutiveFails: 3, sessionId: null },
  message: "",
  acknowledgedAt: null,
});

describe("advance rule (prototype defaults: ≥ 80 % of the last 20 pass AND parents ≥ 70 % “เหมือนตัวอย่าง”)", () => {
  it("the defaults are the brief's example, kept as data", () => {
    expect(PROTOTYPE_ADVANCE_RULE).toEqual({ window: 20, minPassRate: 0.8, minParentSameRate: 0.7, minRated: 10, holdOnStepBack: true, excludeFailedCheckDays: true });
  });

  it("advances when both criteria are met, and says why with the numbers", () => {
    const d = evaluateAdvance(plan(), tries(16, 10, 7), [], NOW);
    expect(d).toMatchObject({ action: "advance", fromStep: 0, toStep: 1, metrics: { window: 20, passed: 16, passRate: 0.8, rated: 10, same: 7, parentSameRate: 0.7 } });
    expect(d.reasons.join("\n")).toMatch(/✓ ผ่าน 80% ของ 20 ครั้งล่าสุด/);
    const next = applyDecision(plan(), d, NOW);
    expect(next.currentStepIndex).toBe(1);
    expect(next.history).toEqual([{ at: NOW.toISOString(), from: 0, to: 1, by: "rule", note: d.reasons.join(" | ") }]);
  });

  it.each([
    ["pass rate 75 %", tries(15, 10, 8), /✗ ผ่าน 75%/],
    ["parents 60 % same", tries(20, 10, 6), /✗ “เหมือนตัวอย่าง” 60%/],
    ["only 9 rated", tries(20, 9, 9), /✗ ผู้ปกครองให้คะแนน 9 ครั้ง/],
    ["only 19 tries", tries(19, 19, 19, undefined, 19), /✗ ฝึกขั้นนี้แล้ว 19\/20 ครั้ง/],
  ])("stays when not met: %s", (_, list, reason) => {
    const d = evaluateAdvance(plan(), list, [], NOW);
    expect(d.action).toBe("stay");
    expect(d.toStep).toBeNull();
    expect(d.reasons.join("\n")).toMatch(reason);
    expect(applyDecision(plan(), d, NOW)).toEqual(plan());
  });

  it("only the last 20 count: an early bad patch does not block a good recent run", () => {
    const early = tries(0, 10, 0, "2026-12-05T02:00:00.000Z", 10);
    expect(evaluateAdvance(plan(), [...early, ...tries(20, 20, 20)], [], NOW).action).toBe("advance");
  });

  it("holds on a step-back inside the window even when the numbers are met; one before the window does not hold", () => {
    const list = tries(20, 20, 20, "2026-12-10T02:00:00.000Z");
    const inside = evaluateAdvance(plan(), list, [stepBackAt("2026-12-10T02:05:30.000Z")], NOW);
    expect(inside).toMatchObject({ action: "hold", metrics: { stepBacksInWindow: 1 } });
    expect(inside.reasons[0]).toMatch(/ถอยด่าน/);
    expect(evaluateAdvance(plan(), list, [stepBackAt("2026-12-09T02:00:00.000Z")], NOW).action).toBe("advance");
    // the rule is data: a plan may switch the hold off
    expect(evaluateAdvance(plan({ rule: { ...PROTOTYPE_ADVANCE_RULE, holdOnStepBack: false } }), list, [stepBackAt("2026-12-10T02:05:30.000Z")], NOW).action).toBe("advance");
  });

  it("never mixes sources: demo tries and demo step-backs do not count for a device plan", () => {
    const demo = tries(20, 20, 20).map((a) => ({ ...a, source: "demo" as const, id: `${a.id}-demo` }));
    expect(evaluateAdvance(plan(), demo, [], NOW)).toMatchObject({ action: "stay", metrics: { window: 0 } });
    expect(evaluateAdvance(plan(), tries(20, 20, 20), [stepBackAt("2026-12-10T02:05:30.000Z", "demo")], NOW).action).toBe("advance");
    expect(evaluateAdvance(plan({ source: "demo" }), demo, [], NOW).action).toBe("advance");
  });

  it("leaves out unusable tries, probe tries, other items, other children, tries before the step began and failed-check days", () => {
    const good = tries(20, 20, 20);
    const noise: AttemptRecord[] = [
      ...series(5, "2026-12-19T02:00:00.000Z", () => ({ itemId: "pa", nasalance: null, issue: "lost", pass: { usable: false, withinThreshold: null, passed: false } })),
      ...series(5, "2026-12-19T03:00:00.000Z", () => ({ itemId: "pa", probe: true, pass: { usable: true, withinThreshold: false, passed: false } })),
      ...series(5, "2026-12-19T04:00:00.000Z", () => ({ itemId: "zz", pass: { usable: true, withinThreshold: false, passed: false } })),
      ...series(5, "2026-12-19T05:00:00.000Z", () => ({ itemId: "pa", childId: "C-021", pass: { usable: true, withinThreshold: false, passed: false } })),
      ...series(5, "2026-11-30T05:00:00.000Z", () => ({ itemId: "pa", pass: { usable: true, withinThreshold: false, passed: false } })),
      ...series(5, "2026-12-19T06:00:00.000Z", () => ({ itemId: "pa", dailyCheck: "fail", pass: { usable: true, withinThreshold: false, passed: false } })),
    ];
    const d = evaluateAdvance(plan(), [...good, ...noise], [], NOW);
    expect(d).toMatchObject({ action: "advance", metrics: { window: 20, passed: 20, excludedUnusable: 5, excludedCheckFailed: 5 } });
    // with the failed-check exclusion switched off, those 5 failing tries enter the window
    const off = evaluateAdvance(plan({ rule: { ...PROTOTYPE_ADVANCE_RULE, excludeFailedCheckDays: false } }), [...good, ...noise], [], NOW);
    expect(off).toMatchObject({ action: "stay", metrics: { passed: 15 } });
  });

  it("after an advance the next step starts empty: the tries of the step before do not count", () => {
    const advanced = applyDecision(plan(), evaluateAdvance(plan(), tries(20, 20, 20), [], NOW), NOW);
    expect(evaluateAdvance(advanced, tries(20, 20, 20), [], new Date("2026-12-21T03:00:00.000Z"))).toMatchObject({ action: "stay", metrics: { window: 0 } });
  });

  it("the last step met → complete (no step to move to); a plan for another month → hold", () => {
    const last = plan({ currentStepIndex: 2 });
    const list = series(20, "2026-12-10T02:00:00.000Z", () => ({ itemId: "s1" }), () => ({ parentRating: "same" }));
    expect(evaluateAdvance(last, list, [], NOW)).toMatchObject({ action: "complete", toStep: null });
    expect(evaluateAdvance(plan(), tries(20, 20, 20), [], new Date("2027-01-02T03:00:00.000Z"))).toMatchObject({ action: "hold" });
  });

  it("thresholds are data: a stricter rule changes the outcome", () => {
    const strict = plan({ rule: { ...PROTOTYPE_ADVANCE_RULE, window: 10, minPassRate: 0.95 } });
    expect(evaluateAdvance(strict, tries(18, 20, 20), [], NOW)).toMatchObject({ action: "stay", metrics: { window: 10 } });
  });

  it("is pure: same input, same answer; the inputs are not changed", () => {
    const list = Object.freeze(tries(16, 10, 7).map((a) => Object.freeze(a)));
    const p = Object.freeze(plan());
    expect(evaluateAdvance(p, list, [], NOW)).toEqual(evaluateAdvance(p, list, [], NOW));
  });
});

describe("plan checks", () => {
  it("accepts the default plan and refuses broken ones", () => {
    expect(validateMonthlyPlan(plan()).ok).toBe(true);
    expect(validateMonthlyPlan(plan({ month: "2026-13" })).errors.month).toBeDefined();
    expect(validateMonthlyPlan(plan({ steps: [] })).errors.steps).toBeDefined();
    expect(validateMonthlyPlan(plan({ steps: [STEPS[0], STEPS[0]] })).errors.steps).toBeDefined();
    expect(validateMonthlyPlan(plan({ rule: { ...PROTOTYPE_ADVANCE_RULE, minPassRate: 1.5 } })).errors.rule).toBeDefined();
    expect(validateMonthlyPlan(plan({ rule: { ...PROTOTYPE_ADVANCE_RULE, minRated: 30 } })).errors.rule).toBeDefined();
    expect(validateMonthlyPlan(plan({ dailyAttemptGoal: 0 })).errors.dailyAttemptGoal).toBeDefined();
    expect(validateMonthlyPlan(plan({ currentStepIndex: 3 })).errors.currentStepIndex).toBeDefined();
  });
});

describe("the app's plan check (default storage)", () => {
  it("saves a plan, reads the child's device tries and parent ratings, and moves the plan on when met", () => {
    const now = new Date(2026, 11, 20, 12, 0);
    const p = newMonthlyPlan({ childId: "C-021", month: "2026-12", steps: STEPS, dailyAttemptGoal: 30 }, new Date(2026, 11, 1));
    expect(saveMonthlyPlan(p).ok).toBe(true);
    for (let i = 0; i < 20; i++) {
      const at = new Date(2026, 11, 18, 9, i).toISOString();
      const r = appendAttempt(newAttempt({ childId: "C-021", itemId: "pa", attemptNo: i + 1, startedAt: at, endedAt: at }));
      if (r.ok && i < 12) rateAttempt(r.record.id, "same");
      appendAttempt(newAttempt({ childId: "C-021", device: MOCK, itemId: "pa", attemptNo: i + 1, startedAt: at, endedAt: at, pass: { usable: true, withinThreshold: false, passed: false } }));
    }
    const r = runAdvanceCheck("C-021", now);
    expect(r?.decision.action).toBe("advance");
    expect(monthlyPlanFor("C-021", "2026-12")?.currentStepIndex).toBe(1);
    expect(runAdvanceCheck("C-999", now)).toBeNull();
  });
});
