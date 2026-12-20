import { alertsTable, attemptsTable, defaultOutbox, monthlyPlansTable } from "../local/tables";
import { applyDecision, evaluateAdvance, monthOf, validateMonthlyPlan, type PlanErrors } from "./evaluate";
import { PROTOTYPE_ADVANCE_RULE, type AdvanceDecision, type MonthlyPlan, type PlanStep } from "./types";

export * from "./types";
export { applyDecision, evaluateAdvance, monthOf, stepStartedAt, validateMonthlyPlan, type PlanErrors } from "./evaluate";

/** A new plan for a child and month, with the prototype rule unless one is given. Not saved. */
export function newMonthlyPlan(input: { childId: string; month: string; steps: PlanStep[]; dailyAttemptGoal: number; source?: "demo" | "device"; rule?: MonthlyPlan["rule"] }, now: Date = new Date()): MonthlyPlan {
  const at = now.toISOString();
  return {
    id: `mp-${input.childId}-${input.month}`,
    childId: input.childId,
    month: input.month,
    steps: input.steps,
    rule: { ...(input.rule ?? PROTOTYPE_ADVANCE_RULE) },
    dailyAttemptGoal: input.dailyAttemptGoal,
    source: input.source ?? "device",
    currentStepIndex: 0,
    history: [],
    createdAt: at,
    updatedAt: at,
  };
}

/** Save (add or replace) a plan after checking it. */
export function saveMonthlyPlan(plan: MonthlyPlan): { ok: boolean; errors: PlanErrors } {
  const v = validateMonthlyPlan(plan);
  if (!v.ok) return v;
  monthlyPlansTable().put(plan);
  defaultOutbox().enqueue("monthly-plan", plan.id);
  return v;
}

export function monthlyPlanFor(childId: string, month: string): MonthlyPlan | undefined {
  return monthlyPlansTable().get(`mp-${childId}-${month}`);
}

/** Evaluate the child's plan for the month of `now` and, if the rule says so, move to the next step and save. */
export function runAdvanceCheck(childId: string, now: Date = new Date()): { plan: MonthlyPlan; decision: AdvanceDecision } | null {
  const plan = monthlyPlanFor(childId, monthOf(now));
  if (!plan) return null;
  const decision = evaluateAdvance(plan, attemptsTable().all(), alertsTable().all(), now);
  const next = applyDecision(plan, decision, now);
  if (next !== plan) {
    monthlyPlansTable().put(next);
    defaultOutbox().enqueue("monthly-plan", next.id);
  }
  return { plan: next, decision };
}
