import { describe, expect, it } from "vitest";
import { DEFAULT_LESSON_ITEMS, lessonItemRef } from "../lesson/session/itemRef";
import { LESSON_DEFAULTS } from "../lesson/session/lessonSession";
import { WORD_BANK } from "../lesson/words/wordBank";
import { firstLessonItem, LESSON_LIMITS, lessonPlanOf, withFirst } from "./lessonPlan";
import { lessonDay } from "./lessonToday";
import { migrate } from "./migrations/core";
import { DEFAULT_PLAN, planToDraft, validatePlan } from "./plan";
import type { Plan } from "./schema";
import { createSeed } from "./seed";
import { findChild, getDB, savePlan } from "./store";

/** Per child, the clinician sets the lesson's words (the first one opens it), the set size and the sets a day. */
const old: Plan = { ...DEFAULT_PLAN, updatedAt: "2026-12-01T00:00:00.000Z" };
const DEFAULTS = { items: [...DEFAULT_LESSON_ITEMS], ...LESSON_DEFAULTS };

describe("lessonPlanOf — what the lesson, Home and the dashboard use", () => {
  it("a plan saved before this setting existed gives 8 tries, 3 sets, opening on ปู", () => {
    expect(old.lesson).toBeUndefined();
    expect(lessonPlanOf(old)).toEqual(DEFAULTS);
    expect(firstLessonItem(old).text).toBe("ปู");
  });

  it("uses the child's own words, in order, and the child's own numbers", () => {
    const plan: Plan = { ...old, lesson: { items: ["t-word-turtle", "t-syl-aa"].filter((id) => lessonItemRef(id)), setSize: 5, setsPerDay: 2 } };
    const l = lessonPlanOf(plan);
    expect(l).toMatchObject({ setSize: 5, setsPerDay: 2 });
    expect(l.items).toEqual(plan.lesson!.items.length > 0 ? plan.lesson!.items : DEFAULTS.items);
    expect(lessonDay(0, l)).toMatchObject({ goal: 10, setSize: 5 });
    expect(lessonDay(0, l).sets).toHaveLength(2);
  });

  it("never breaks on damaged or foreign saved values", () => {
    const from = (lesson: unknown) => lessonPlanOf({ lesson } as Pick<Plan, "lesson">);
    expect(from(null)).toEqual(DEFAULTS);
    expect(from({ items: ["no-such-word"], setSize: "8", setsPerDay: NaN })).toEqual(DEFAULTS);
    expect(from({ items: ["p-syl-aa", "gone", "p-syl-aa", 7], setSize: 999, setsPerDay: 0 })).toEqual({ items: ["p-syl-aa"], setSize: LESSON_LIMITS.setSize.max, setsPerDay: LESSON_LIMITS.setsPerDay.min });
  });

  it("every word the clinician can choose can open in the lesson", () => {
    for (const w of WORD_BANK) expect(lessonItemRef(w.id), w.id).toBeDefined();
  });
});

describe("withFirst", () => {
  it("moves the chosen word to the front and keeps the others in order", () => {
    expect(withFirst(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(withFirst(["a", "b"], "a")).toEqual(["a", "b"]);
    expect(withFirst(["a", "b"], "x")).toEqual(["a", "b"]);
  });
});

describe("the plan form", () => {
  const draft = planToDraft(old);

  it("opening an old plan shows the defaults and is not an unsaved change", () => {
    expect(draft).toMatchObject({ lessonItems: DEFAULTS.items, lessonSetSize: "8", lessonSets: "3" });
    expect(planToDraft(old)).toEqual(draft);
  });

  it("saves the setting, and saving something else later keeps it", () => {
    const first = validatePlan({ ...draft, lessonItems: ["p-word-duck", "p-syl-uu"], lessonSetSize: "6", lessonSets: "2" });
    if (!first.ok) throw new Error(JSON.stringify(first.errors));
    expect(first.plan.lesson).toEqual({ items: ["p-word-duck", "p-syl-uu"], setSize: 6, setsPerDay: 2 });
    const again = validatePlan({ ...planToDraft({ ...first.plan, updatedAt: "" }), dailyMinutes: "12" });
    expect(again.ok && again.plan.lesson).toEqual(first.plan.lesson);
  });

  it.each([
    ["lessonItems", [], /อย่างน้อย 1 คำ/],
    ["lessonItems", Array.from({ length: LESSON_LIMITS.items.max + 1 }, (_, i) => WORD_BANK[i].id), /สูงสุด/],
    ["lessonSetSize", String(LESSON_LIMITS.setSize.max + 1), /ระหว่าง/],
    ["lessonSetSize", "", /จำนวนเต็ม/],
    ["lessonSets", "0", /ระหว่าง/],
  ] as const)("refuses %s = %s with a message on that field", (field, value, message) => {
    const r = validatePlan({ ...draft, [field]: value });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[field]).toMatch(message);
  });
});

describe("saved data", () => {
  it("data written before the setting loads as it was, and data with it keeps it", () => {
    const d = createSeed(new Date("2026-12-01T00:00:00.000Z"));
    const raw = JSON.parse(JSON.stringify(d));
    const loaded = migrate(raw);
    expect(loaded).not.toBeNull();
    expect(lessonPlanOf(loaded!.children[0].plan)).toEqual(DEFAULTS);
    raw.children[0].plan.lesson = { items: ["p-syl-ii"], setSize: 4, setsPerDay: 1 };
    expect(lessonPlanOf(migrate(raw)!.children[0].plan)).toEqual({ items: ["p-syl-ii"], setSize: 4, setsPerDay: 1 });
  });

  it("is one child's setting: the other children keep theirs", () => {
    const [a, b] = getDB().children;
    const r = validatePlan({ ...planToDraft(a.plan), lessonItems: ["p-syl-ii"], lessonSetSize: "4", lessonSets: "1" });
    if (!r.ok) throw new Error();
    savePlan(a.id, r.plan);
    expect(lessonPlanOf(findChild(getDB(), a.id).plan)).toEqual({ items: ["p-syl-ii"], setSize: 4, setsPerDay: 1 });
    expect(lessonPlanOf(findChild(getDB(), b.id).plan)).toEqual(DEFAULTS);
  });
});
