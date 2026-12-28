import { DEFAULT_LESSON_ITEMS } from "../lesson/session/itemRef";
import { LESSON_DEFAULTS } from "../lesson/session/lessonSession";
import { getItem, type WordItem } from "../lesson/words/wordBank";
import type { LessonSetting, Plan } from "./schema";

/**
 * The lesson "ครูพาพูด" as the clinician set it for one child (plan.lesson): the words in order (the first one opens the
 * lesson), the tries in a set and the sets in a day. The limits keep Home's rows of dots on one line and on one screen
 * at every checked size (360 px phones, 1280 × 720 laptops); they are layout limits, not clinical ones.
 */
export const LESSON_LIMITS = {
  setSize: { min: 3, max: 10 },
  setsPerDay: { min: 1, max: 4 },
  items: { min: 1, max: 12 },
} as const;

const within = (v: unknown, { min, max }: { min: number; max: number }, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback);

/** The setting to use: the defaults (8, 3, opening on ปู) for a plan without one, and for any part that cannot be read. */
export function lessonPlanOf(plan: Pick<Plan, "lesson">): LessonSetting {
  const l: Partial<LessonSetting> = plan.lesson ?? {};
  const known = Array.isArray(l.items) ? [...new Set(l.items)].filter((id) => getItem(id) !== undefined).slice(0, LESSON_LIMITS.items.max) : [];
  return {
    items: known.length > 0 ? known : [...DEFAULT_LESSON_ITEMS],
    setSize: within(l.setSize, LESSON_LIMITS.setSize, LESSON_DEFAULTS.setSize),
    setsPerDay: within(l.setsPerDay, LESSON_LIMITS.setsPerDay, LESSON_DEFAULTS.setsPerDay),
  };
}

/** The word the lesson opens on (Home shows it on the lesson's card). */
export function firstLessonItem(plan: Pick<Plan, "lesson">): WordItem {
  return getItem(lessonPlanOf(plan).items[0]) as WordItem;
}

/** The list with `id` first; the others keep their order. An id that is not in the list changes nothing. */
export function withFirst(items: readonly string[], id: string): string[] {
  return items.includes(id) ? [id, ...items.filter((x) => x !== id)] : [...items];
}
