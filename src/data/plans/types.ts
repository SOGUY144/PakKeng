/**
 * The therapist's monthly plan with automatic advance rules (brief 4.9 "หมอตั้งแผนรายเดือนพร้อมกฎเลื่อนขั้นอัตโนมัติ").
 * Rules are data, so a therapist can change them per child; the numbers below are PROTOTYPE DEFAULTS, not
 * clinically validated thresholds.
 */

/** The ladder of brief 4.7: single sound → syllable → word → sentence. */
export type StepLevel = "sound" | "syllable" | "word" | "sentence";
export const STEP_LEVEL_LABEL: Record<StepLevel, string> = { sound: "เสียงเดี่ยว", syllable: "พยางค์", word: "คำ", sentence: "ประโยค" };

export interface PlanStep {
  id: string;
  /** Short Thai label for the therapist, e.g. "พยางค์ ปา ตา กา". */
  label: string;
  level: StepLevel;
  /** Word-bank item ids (#7) practised in this step. */
  itemIds: string[];
}

export interface AdvanceRule {
  /** Look at the last N tries of the current step (usable, not probe). */
  window: number;
  /** Share of those tries that passed (pass.passed). */
  minPassRate: number;
  /** Share of the rated tries the parent marked "เหมือนตัวอย่าง". */
  minParentSameRate: number;
  /** At least this many tries of the window must carry a parent rating. */
  minRated: number;
  /** Hold (no advance) while a step-back happened inside the window: the child first shows a full window after it. */
  holdOnStepBack: boolean;
  /** Leave out tries made on a day whose daily check failed (brief 4.8). */
  excludeFailedCheckDays: boolean;
}

/** Prototype defaults from the brief's example: advance when ≥ 80 % of the last 20 pass and parents say "same" ≥ 70 %. */
export const PROTOTYPE_ADVANCE_RULE: AdvanceRule = {
  window: 20,
  minPassRate: 0.8,
  minParentSameRate: 0.7,
  minRated: 10,
  holdOnStepBack: true,
  excludeFailedCheckDays: true,
};

export interface StepChange {
  at: string;
  from: number;
  to: number;
  by: "rule" | "therapist";
  note: string;
}

export interface MonthlyPlan {
  /** `mp-<childId>-<month>` — one plan per child per month. */
  id: string;
  childId: string;
  /** "YYYY-MM" (local calendar month). */
  month: string;
  steps: PlanStep[];
  rule: AdvanceRule;
  /** Target tries per day (brief 4.7 counts tries, not minutes or stars). */
  dailyAttemptGoal: number;
  /** Whose tries the rule reads: "device" for real practice; "demo" only to demonstrate the rule. Never mixed. */
  source: "demo" | "device";
  currentStepIndex: number;
  /** Step changes, oldest first. The current step started at the last change (or at createdAt). */
  history: StepChange[];
  createdAt: string;
  updatedAt: string;
}

export type AdvanceAction = "advance" | "stay" | "hold" | "complete";

export interface AdvanceMetrics {
  /** Tries of the current step since it started (after exclusions). */
  considered: number;
  /** Tries in the window (≤ rule.window). */
  window: number;
  passed: number;
  passRate: number | null;
  rated: number;
  same: number;
  parentSameRate: number | null;
  excludedUnusable: number;
  excludedCheckFailed: number;
  stepBacksInWindow: number;
}

export interface AdvanceDecision {
  /** advance = move to the next step · stay = keep practising (criteria not met) · hold = blocked (step-back, plan month over) · complete = last step met. */
  action: AdvanceAction;
  fromStep: number;
  toStep: number | null;
  /** Thai, therapist-facing: every criterion with its number, met or not. */
  reasons: string[];
  metrics: AdvanceMetrics;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

export function isMonthlyPlan(x: unknown): x is MonthlyPlan {
  return (
    isObj(x) &&
    typeof x.id === "string" &&
    typeof x.childId === "string" &&
    typeof x.month === "string" &&
    Array.isArray(x.steps) &&
    isObj(x.rule) &&
    typeof x.currentStepIndex === "number" &&
    Array.isArray(x.history) &&
    (x.source === "demo" || x.source === "device")
  );
}
