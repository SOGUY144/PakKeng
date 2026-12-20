import type { AlertRecord } from "../alerts/types";
import type { AttemptRecord } from "../attempts/types";
import type { AdvanceDecision, AdvanceRule, MonthlyPlan, PlanStep } from "./types";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

/** "YYYY-MM" of a local date. */
export function monthOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** When the plan's current step started: its last step change, or when the plan was made. */
export function stepStartedAt(plan: MonthlyPlan): string {
  return plan.history.length > 0 ? plan.history[plan.history.length - 1].at : plan.createdAt;
}

/**
 * Should the child move to the next step? A pure function of the plan, the tries and the alerts, so the same data
 * always gives the same answer and every reason is shown with its number.
 *
 * Read: tries of the plan's source (never mixed), of the current step's items, since the step started, not probe
 * tries, with a usable signal, and (by default) not on a day whose daily check failed. The window is the last
 * `rule.window` of them. Order of the decision:
 *  1. hold     — the plan's month is not now, or a step-back happened inside the window (holdOnStepBack);
 *  2. stay     — fewer tries than the window, or a criterion is not met;
 *  3. advance  — pass rate and parent "same" rate both met (complete when this is already the last step).
 */
export function evaluateAdvance(plan: MonthlyPlan, attempts: readonly AttemptRecord[], alerts: readonly AlertRecord[], now: Date): AdvanceDecision {
  const rule: AdvanceRule = plan.rule;
  const from = plan.currentStepIndex;
  const step: PlanStep | undefined = plan.steps[from];
  const items = new Set(step?.itemIds ?? []);
  const since = Date.parse(stepStartedAt(plan));
  const nowMs = now.getTime();

  const ofStep = attempts
    .filter((a) => a.childId === plan.childId && a.source === plan.source && !a.probe && items.has(a.itemId))
    .filter((a) => {
      const t = Date.parse(a.startedAt);
      return t >= since && t <= nowMs;
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.attemptNo - b.attemptNo);
  const excludedUnusable = ofStep.filter((a) => !a.pass.usable).length;
  const usable = ofStep.filter((a) => a.pass.usable);
  const excludedCheckFailed = rule.excludeFailedCheckDays ? usable.filter((a) => a.dailyCheck === "fail").length : 0;
  const considered = rule.excludeFailedCheckDays ? usable.filter((a) => a.dailyCheck !== "fail") : usable;
  const win = considered.slice(-rule.window);

  const passed = win.filter((a) => a.pass.passed).length;
  const rated = win.filter((a) => a.parentRating !== null);
  const same = rated.filter((a) => a.parentRating === "same").length;
  const passRate = win.length > 0 ? passed / win.length : null;
  const parentSameRate = rated.length > 0 ? same / rated.length : null;
  const windowStart = win.length > 0 ? Date.parse(win[0].startedAt) : since;
  const stepBacks = alerts.filter((a) => a.kind === "step-back" && a.childId === plan.childId && a.source === plan.source && Date.parse(a.at) >= windowStart && Date.parse(a.at) <= nowMs).length;

  const metrics = { considered: considered.length, window: win.length, passed, passRate, rated: rated.length, same, parentSameRate, excludedUnusable, excludedCheckFailed, stepBacksInWindow: stepBacks };
  const reasons: string[] = [];
  const decide = (action: AdvanceDecision["action"]): AdvanceDecision => ({ action, fromStep: from, toStep: action === "advance" ? from + 1 : null, reasons, metrics });

  if (!step) {
    reasons.push("แผนนี้ไม่มีขั้นปัจจุบัน ให้หมอตรวจแผน");
    return decide("hold");
  }
  const [y, m] = plan.month.split("-").map(Number);
  const monthStart = new Date(y, m - 1, 1).getTime();
  const monthEnd = new Date(y, m, 1).getTime();
  if (!(nowMs >= monthStart && nowMs < monthEnd)) {
    reasons.push(`แผนนี้เป็นของเดือน ${plan.month} ไม่ใช่เดือนนี้ ให้หมอตั้งแผนเดือนใหม่ก่อนเลื่อนขั้น`);
    return decide("hold");
  }
  if (rule.holdOnStepBack && stepBacks > 0) {
    reasons.push(`มีการถอยด่าน ${stepBacks} ครั้งในช่วง ${rule.window} ครั้งล่าสุด จึงพักการเลื่อนขั้นไว้จนกว่าจะฝึกครบ ${rule.window} ครั้งหลังถอยด่าน`);
    return decide("hold");
  }

  const enough = win.length >= rule.window;
  const passOk = passRate !== null && passRate >= rule.minPassRate;
  const ratedOk = rated.length >= rule.minRated;
  const sameOk = parentSameRate !== null && parentSameRate >= rule.minParentSameRate;
  reasons.push(`${enough ? "✓" : "✗"} ฝึกขั้นนี้แล้ว ${win.length}/${rule.window} ครั้ง (นับเฉพาะครั้งที่สัญญาณใช้ได้${rule.excludeFailedCheckDays ? " ไม่นับวันที่เช็กก่อนเล่นไม่ผ่าน" : ""})`);
  reasons.push(`${passOk ? "✓" : "✗"} ผ่าน ${pct(passRate)} ของ ${win.length} ครั้งล่าสุด (เกณฑ์ ≥ ${pct(rule.minPassRate)})`);
  reasons.push(`${ratedOk ? "✓" : "✗"} ผู้ปกครองให้คะแนน ${rated.length} ครั้ง (ต้องมี ≥ ${rule.minRated})`);
  reasons.push(`${sameOk ? "✓" : "✗"} “เหมือนตัวอย่าง” ${pct(parentSameRate)} ของครั้งที่ให้คะแนน (เกณฑ์ ≥ ${pct(rule.minParentSameRate)})`);
  if (!(enough && passOk && ratedOk && sameOk)) return decide("stay");
  if (from >= plan.steps.length - 1) {
    reasons.push("ผ่านเกณฑ์ของขั้นสุดท้ายในแผนเดือนนี้แล้ว ให้หมอดูและตั้งขั้นต่อไป");
    return decide("complete");
  }
  reasons.push(`เลื่อนไปขั้น “${plan.steps[from + 1].label}” ได้ (เกณฑ์ตัวอย่างของต้นแบบ ให้หมอทบทวน)`);
  return decide("advance");
}

/** The plan after a decision: only "advance" changes it (next step + a history entry by "rule"). Pure. */
export function applyDecision(plan: MonthlyPlan, d: AdvanceDecision, now: Date): MonthlyPlan {
  if (d.action !== "advance" || d.toStep === null || d.fromStep !== plan.currentStepIndex) return plan;
  const at = now.toISOString();
  return {
    ...plan,
    currentStepIndex: d.toStep,
    history: [...plan.history, { at, from: d.fromStep, to: d.toStep, by: "rule", note: d.reasons.join(" | ") }],
    updatedAt: at,
  };
}

export type PlanErrors = Partial<Record<"month" | "steps" | "rule" | "dailyAttemptGoal" | "currentStepIndex" | "childId", string>>;

/** Check a plan before saving. Limits are sanity bounds, not clinical advice. */
export function validateMonthlyPlan(p: MonthlyPlan): { ok: boolean; errors: PlanErrors } {
  const e: PlanErrors = {};
  if (!p.childId) e.childId = "ต้องระบุรหัสเด็ก";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month ?? "")) e.month = "เดือนต้องอยู่ในรูป ปปปป-ดด";
  const ids = (p.steps ?? []).map((s) => s.id);
  if (!Array.isArray(p.steps) || p.steps.length === 0) e.steps = "ต้องมีอย่างน้อย 1 ขั้น";
  else if (new Set(ids).size !== ids.length) e.steps = "รหัสขั้นซ้ำกัน";
  else if (p.steps.some((s) => !s.id || !s.label || !Array.isArray(s.itemIds) || s.itemIds.length === 0)) e.steps = "ทุกขั้นต้องมีชื่อและคำอย่างน้อย 1 คำ";
  const r = p.rule;
  const rate = (v: number) => typeof v === "number" && v >= 0 && v <= 1;
  if (!r || !Number.isInteger(r.window) || r.window < 5 || r.window > 200 || !rate(r.minPassRate) || !rate(r.minParentSameRate) || !Number.isInteger(r.minRated) || r.minRated < 0 || r.minRated > r.window) {
    e.rule = "กฎเลื่อนขั้นไม่ถูกต้อง (ช่วง 5–200 ครั้ง, อัตรา 0–1, จำนวนคะแนนผู้ปกครองไม่เกินช่วง)";
  }
  if (!Number.isInteger(p.dailyAttemptGoal) || p.dailyAttemptGoal < 1 || p.dailyAttemptGoal > 500) e.dailyAttemptGoal = "เป้าจำนวนครั้งต่อวันต้องเป็น 1–500";
  if (!e.steps && !(Number.isInteger(p.currentStepIndex) && p.currentStepIndex >= 0 && p.currentStepIndex < p.steps.length)) e.currentStepIndex = "ขั้นปัจจุบันไม่อยู่ในแผน";
  return { ok: Object.keys(e).length === 0, errors: e };
}
