import { LESSON_LIMITS } from "./lessonPlan";
import type { PlanDraft } from "./plan";

const whole = (raw: string): number | null => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null);

/** One press of − or + beside a number field: stays inside the limits, and starts from the lowest value when the field holds no number. */
export function stepValue(raw: string, delta: 1 | -1, min: number, max: number): string {
  const n = whole(raw);
  return String(n === null ? min : Math.min(max, Math.max(min, n + delta)));
}

/** Tries a day in the lesson from what is typed now; null while either number could not be saved. */
export function lessonTotal(d: Pick<PlanDraft, "lessonSetSize" | "lessonSets">): { setSize: number; sets: number; total: number } | null {
  const setSize = whole(d.lessonSetSize);
  const sets = whole(d.lessonSets);
  const { setSize: s, setsPerDay: p } = LESSON_LIMITS;
  if (setSize === null || sets === null || setSize < s.min || setSize > s.max || sets < p.min || sets > p.max) return null;
  return { setSize, sets, total: setSize * sets };
}
