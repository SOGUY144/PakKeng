import { describe, expect, it } from "vitest";
import { appendAttempt, listAttempts } from "./attempts";
import type { NewAttempt } from "./attempts/types";
import { lessonTries } from "./lessonToday";
import { bedView, chooseEgg, EGG_ATTEMPTS, eggView, EMPTY_LEDGER, attemptsOnDay, gameAttemptsOnDay, getRewardDB, harvestBed, hatchEgg, ledgerOf, outfitOf, plantSeed, rewardsOf, starsFor, totalAttempts, wearViews, withEgg, withPlant, type RewardDB } from "./rewards";
import type { DemoDB } from "./schema";
import { createSeed } from "./seed";
import { clearDemoPlays, getDB, updateRewards } from "./store";
import { attemptRecord, DEVICE, MOCK, newAttempt } from "./testkit";

/** The lesson "ครูพาพูด" grows the island like the games do: one usable try = one, whatever its result. */
const T = "2026-12-17T02:00:00.000Z";
const at = (min: number) => new Date(Date.parse(T) + min * 60_000).toISOString();
let n = 0;
const lessonTry = (startedAt: string, over: Partial<NewAttempt> = {}): Partial<NewAttempt> => {
  n += 1;
  return { childId: "C-014", device: MOCK, sessionId: null, lessonId: "lesson-a", startedAt, attemptNo: n, ...over };
};
const base: DemoDB = { ...createSeed(new Date(T)), sessions: [] };
const child = base.children.find((c) => c.id === "C-014")!;
const withTries = (list: Partial<NewAttempt>[]): RewardDB => ({ ...base, lesson: lessonTries(list.map((a) => attemptRecord(a))) });
const many = (count: number, over: Partial<NewAttempt> = {}) => Array.from({ length: count }, (_, i) => lessonTry(at(i + 1), over));

describe("lesson tries grow the island", () => {
  it("an egg, a plant and new clothes grow from usable tries", () => {
    const d = withTries(many(EGG_ATTEMPTS));
    expect(totalAttempts(d, child.id, "demo")).toBe(EGG_ATTEMPTS);
    expect(eggView(d, child.id, "demo", withEgg(EMPTY_LEDGER, "sun", T))).toMatchObject({ tries: EGG_ATTEMPTS, ready: true });
    expect(bedView(d, child.id, "demo", withPlant(EMPTY_LEDGER, 0, "carrot", T), 0, Date.parse(T)).tries).toBe(EGG_ATTEMPTS);
    expect(wearViews(d, child, "demo").find((w) => w.id === "jersey")).toMatchObject({ unlocked: true });
  });

  it("the result, the loudness and the nasal value never change what is earned", () => {
    const same = (over: Partial<NewAttempt>) => totalAttempts(withTries(many(4, over)), child.id, "demo");
    expect(same({ nasalance: 5, oralDb: -10, pass: { usable: true, withinThreshold: true, passed: true } })).toBe(4);
    expect(same({ nasalance: 90, oralDb: -35, pass: { usable: true, withinThreshold: false, passed: false }, parentRating: "different" })).toBe(4);
  });

  it("an unusable signal and the weekly probe earn nothing, and tries before the egg was picked do not count for it", () => {
    const off = { usable: false, withinThreshold: null, passed: false };
    expect(totalAttempts(withTries([...many(2, { nasalance: null, pass: off, issue: "lost" }), ...many(2, { probe: true })]), child.id, "demo")).toBe(0);
    expect(eggView(withTries([lessonTry(at(-5)), lessonTry(at(5))]), child.id, "demo", withEgg(EMPTY_LEDGER, "sun", T))?.tries).toBe(1);
  });

  it("demo and device are two pools, and another child's tries are theirs", () => {
    const d = withTries([...many(3), ...many(2, { device: DEVICE }), ...many(4, { childId: "C-021" })]);
    expect(totalAttempts(d, child.id, "demo")).toBe(3);
    expect(totalAttempts(d, child.id, "device")).toBe(2);
    expect(totalAttempts(d, "C-021", "demo")).toBe(4);
  });

  it("adds to the day's tries on the island; the dashboard's games row stays games only; no stars", () => {
    const d = withTries(many(3));
    expect(attemptsOnDay(d, child.id, "demo", "2026-12-17")).toBe(3);
    expect(gameAttemptsOnDay(d, child.id, "demo", "2026-12-17")).toBe(0);
    expect(starsFor(d, child, "demo")).toBe(child.sampleStars);
  });
});

describe("in the app's own storage", () => {
  const id = "C-014";
  const count = () => totalAttempts(getRewardDB(), id, "demo");
  const say = (k: number) => Array.from({ length: k }, () => newAttempt(lessonTry(new Date(Date.now() + 1000 + n).toISOString())));

  it("the same try saved again (a reload, a second save) is one, and an egg grown by the lesson can hatch once", () => {
    const before = count();
    chooseEgg(id, "demo", "sun");
    const tries = say(EGG_ATTEMPTS);
    tries.slice(0, -1).forEach(appendAttempt);
    expect(hatchEgg(id, "demo")).toBeNull();
    tries.forEach(appendAttempt);
    tries.forEach(appendAttempt);
    expect(count() - before).toBe(EGG_ATTEMPTS);
    expect(hatchEgg(id, "demo")).toBe("chick");
    expect(hatchEgg(id, "demo")).toBeNull();
    expect(ledgerOf(rewardsOf(getDB(), id), "demo").pets.filter((p) => p === "chick")).toHaveLength(1);
  });

  it("a plant grown by the lesson can be picked, once", () => {
    plantSeed(id, "demo", 0, "carrot");
    updateRewards(id, (r) => {
      const l = ledgerOf(r!, "demo");
      return { ...r!, ledgers: { ...r!.ledgers, demo: { ...l, beds: l.beds.map((b, i) => (i === 0 && b ? { ...b, since: new Date(Date.now() - 2 * 86_400_000).toISOString() } : b)) } } };
    });
    say(18).forEach(appendAttempt);
    expect(harvestBed(id, "demo", 0)).toBe("carrot");
    expect(harvestBed(id, "demo", 0)).toBeNull();
  });

  it("clothes earned in the lesson are worn everywhere, and clearing the demo takes the tries with it", () => {
    updateRewards(id, (r) => ({ ...r!, wear: ["jersey"] }));
    expect(outfitOf(getRewardDB(), child, "demo")).toBe("jersey");
    clearDemoPlays();
    expect(listAttempts({ childId: id, source: "demo" })).toEqual([]);
    expect(count()).toBe(0);
  });
});
