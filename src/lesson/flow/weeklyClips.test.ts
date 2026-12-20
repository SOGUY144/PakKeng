import { describe, expect, it } from "vitest";
import { mulberry32 } from "./random";
import { CLIP_REASON_LABEL, pickWeeklyClips, type ClipSource } from "./weeklyClips";

const DAY = 24 * 60 * 60 * 1000;
const MON = Date.UTC(2026, 11, 21, 0, 0, 0);
const at = (day: number, min = 0) => new Date(MON + day * DAY + min * 60_000).toISOString();
const WEEK = { from: at(0), to: at(7) };

let n = 0;
/** A plain attempt: oral word, threshold 30, nasalance 10 (far from it), liked, with audio, not a step-back. */
function rec(over: Partial<ClipSource> = {}): ClipSource {
  n += 1;
  const id = over.id ?? `r${String(n).padStart(3, "0")}`;
  return {
    id,
    childId: "C-TEST-01",
    source: "device",
    itemId: "w-pu",
    startedAt: at(1, n),
    audioRef: `clip-${id}`,
    rating: "like",
    nasalance: 10,
    loudEnough: true,
    threshold: { maxNasalance: 30 },
    stepBack: false,
    outcome: "pass",
    pass: { word: true },
    ...over,
  };
}

const plain = (k: number, over: Partial<ClipSource> = {}) => Array.from({ length: k }, () => rec(over));

describe("weekly clip pick: at most 5 clips for the therapist", () => {
  it("never returns more than 5, whatever is asked, with at most one random control", () => {
    const records = [...plain(20, { rating: "notLike", pass: { word: false } }), ...plain(20)];
    for (const max of [5, 10, 100]) {
      const r = pickWeeklyClips(records, { seed: 1, max });
      expect(r.clips).toHaveLength(5);
      expect(r.clips.filter((c) => c.reason === "control")).toHaveLength(1);
    }
    expect(pickWeeklyClips(records, { seed: 1, max: 3 }).clips).toHaveLength(3);
  });

  it("returns nothing for an empty week", () => {
    expect(pickWeeklyClips([], { seed: 1 })).toEqual({ clips: [], flaggedWithoutAudio: 0, considered: 0 });
  });

  it("takes one of each priority in order — new word, parent not-like, near threshold, step-back — then one control", () => {
    const records = [
      rec({ id: "first", itemId: "w-pla", startedAt: at(2) }),
      rec({ id: "notlike", rating: "notLike", pass: { word: false } }),
      rec({ id: "near", nasalance: 28 }),
      rec({ id: "back", stepBack: true, nasalance: 70 }),
      ...plain(6),
    ];
    const r = pickWeeklyClips(records, { seed: 7, newlyOpened: { "w-pla": at(2) } });
    expect(r.clips.map((c) => [c.recordId, c.reason])).toEqual([
      ["first", "firstAttemptNewWord"],
      ["notlike", "parentNotLike"],
      ["near", "nearThreshold"],
      ["back", "stepBack"],
      [expect.stringMatching(/^r\d+$/), "control"],
    ]);
    expect(CLIP_REASON_LABEL.parentNotLike).toBe("ผู้ปกครองกด “ไม่เหมือนตัวอย่าง”");
  });

  it("goes round the priorities again when some are empty, spreading picks over different words", () => {
    const records = [
      rec({ id: "a1", itemId: "A", rating: "notLike", pass: { word: false }, startedAt: at(1) }),
      rec({ id: "a2", itemId: "A", rating: "notLike", pass: { word: false }, startedAt: at(2) }),
      rec({ id: "a3", itemId: "A", rating: "notLike", pass: { word: false }, startedAt: at(3) }),
      rec({ id: "b1", itemId: "B", rating: "notLike", pass: { word: false }, startedAt: at(1, 5) }),
      rec({ id: "c1", itemId: "C", startedAt: at(4) }),
    ];
    const r = pickWeeklyClips(records, { seed: 3 });
    // most recent first, but a word already picked waits until the other words had a turn
    expect(r.clips.map((c) => c.recordId)).toEqual(["a3", "b1", "a2", "a1", "c1"]);
    expect(r.clips[4].reason).toBe("control");
  });

  it("first attempts of a newly opened word: only at/after the opening, the first few per word, earliest first", () => {
    const records = [
      rec({ id: "before", itemId: "w-pla", startedAt: at(1), rating: "notLike", pass: { word: false } }),
      rec({ id: "p1", itemId: "w-pla", startedAt: at(2, 1) }),
      rec({ id: "p2", itemId: "w-pla", startedAt: at(2, 2) }),
      rec({ id: "p3", itemId: "w-pla", startedAt: at(2, 3) }),
      rec({ id: "p4", itemId: "w-pla", startedAt: at(2, 4) }),
      rec({ id: "k1", itemId: "w-kai", startedAt: at(3, 1) }),
    ];
    const r = pickWeeklyClips(records, { seed: 1, newlyOpened: { "w-pla": at(2), "w-kai": at(3) }, firstAttemptsPerItem: 2, max: 4 });
    // round-robin: new word p1, parent not-like "before" (made before the opening, so not a first attempt),
    // then new word k1 ahead of p2 because w-kai has no clip yet
    expect(r.clips.slice(0, 3).map((c) => [c.recordId, c.reason])).toEqual([
      ["p1", "firstAttemptNewWord"],
      ["before", "parentNotLike"],
      ["k1", "firstAttemptNewWord"],
    ]);
    // p2 is still a first attempt (flagged), so the control comes from p3/p4, which are past the first 2
    expect(r.clips[3].reason).toBe("control");
    expect(["p3", "p4"]).toContain(r.clips[3].recordId);
  });

  it("does not count a not-like that was only a dropped ล/ร (the word was accepted)", () => {
    const r = pickWeeklyClips([rec({ id: "forgiven", rating: "notLike", pass: { word: true } })], { seed: 1 });
    expect(r.clips.map((c) => c.reason)).toEqual(["control"]);
  });

  it("near the threshold: within the margin on either side of a bound, closest first; quiet attempts are not judged", () => {
    const records = [
      rec({ id: "far", nasalance: 10 }),
      rec({ id: "under4", nasalance: 26 }),
      rec({ id: "over1", nasalance: 31 }),
      rec({ id: "over6", nasalance: 36 }),
      rec({ id: "quiet", nasalance: 30, loudEnough: false }),
      rec({ id: "clipped", nasalance: 30, outcome: "unusable" }),
      rec({ id: "none", nasalance: null }),
      rec({ id: "minEdge", itemId: "w-ma", nasalance: 47, threshold: { maxNasalance: 100, minNasalance: 45 } }),
    ];
    const r = pickWeeklyClips(records, { seed: 1, max: 4 });
    expect(r.clips.slice(0, 3).map((c) => [c.recordId, c.reason])).toEqual([
      ["over1", "nearThreshold"],
      ["minEdge", "nearThreshold"],
      ["under4", "nearThreshold"],
    ]);
    expect(pickWeeklyClips(records, { seed: 1, nearMargin: 6, max: 5 }).clips.map((c) => c.recordId)).toContain("over6");
  });

  it("lists the other priorities a clip also matches", () => {
    const r = pickWeeklyClips([rec({ id: "x", rating: "notLike", pass: { word: false }, nasalance: 29, stepBack: true })], { seed: 1 });
    expect(r.clips[0]).toMatchObject({ recordId: "x", reason: "parentNotLike", alsoMatches: ["nearThreshold", "stepBack"] });
  });
});

describe("records without audio", () => {
  it("are never picked; the next candidate with audio is used and the missing ones are counted", () => {
    const records = [
      rec({ id: "silent-notlike", rating: "notLike", pass: { word: false }, audioRef: null, startedAt: at(5) }),
      rec({ id: "notlike-ok", rating: "notLike", pass: { word: false }, startedAt: at(4) }),
      rec({ id: "silent-plain", audioRef: null }),
      rec({ id: "empty-ref", audioRef: "", stepBack: true }),
    ];
    const r = pickWeeklyClips(records, { seed: 1 });
    expect(r.clips.map((c) => c.recordId)).toEqual(["notlike-ok"]);
    expect(r.flaggedWithoutAudio).toBe(2);
    expect(r.considered).toBe(4);
  });

  it("work when no record has audio yet (hardware not sending clips)", () => {
    const r = pickWeeklyClips(plain(8, { audioRef: null, rating: "notLike", pass: { word: false } }), { seed: 1 });
    expect(r.clips).toEqual([]);
    expect(r.flaggedWithoutAudio).toBe(8);
  });
});

describe("deterministic for a seed", () => {
  const records = [rec({ id: "nl", rating: "notLike", pass: { word: false } }), ...plain(12)];

  it("gives the same picks for the same seed, whatever order the records come in", () => {
    const a = pickWeeklyClips(records, { seed: 42 });
    const shuffled = [...records];
    const rng = mulberry32(9);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    expect(pickWeeklyClips(shuffled, { seed: 42 })).toEqual(a);
  });

  it("the random control changes with the seed and prefers a clip with no flag", () => {
    const controls = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const c = pickWeeklyClips(records, { seed }).clips.find((x) => x.reason === "control");
      expect(c).toBeDefined();
      expect(c?.recordId).not.toBe("nl");
      controls.add(c?.recordId ?? "");
    }
    expect(controls.size).toBeGreaterThan(3);
  });

  it("never takes a left-over flagged clip as the control while an unflagged clip exists", () => {
    // 6 not-likes: 4 fill the priority slots, 2 are left over and flagged; one ordinary clip exists
    const records = [...plain(6, { rating: "notLike", pass: { word: false } }), rec({ id: "ordinary" })];
    for (let seed = 1; seed <= 20; seed++) {
      const control = pickWeeklyClips(records, { seed }).clips.find((c) => c.reason === "control");
      expect(control?.recordId).toBe("ordinary");
    }
  });

  it("uses a flagged clip as the control only when no unflagged clip is left", () => {
    const flagged = plain(6, { rating: "notLike", pass: { word: false } });
    const r = pickWeeklyClips(flagged, { seed: 5 });
    expect(r.clips).toHaveLength(5);
    expect(r.clips[4].reason).toBe("control");
  });
});

describe("week, child and source filters", () => {
  it("does not call attempts 'first' again in a later week when the earlier records are given", () => {
    const opened = at(-14); // the word was opened two weeks ago
    const earlier = plain(3, { itemId: "w-pla", startedAt: at(-13) });
    const thisWeek = [rec({ id: "now1", itemId: "w-pla", startedAt: at(2) }), rec({ id: "now2", itemId: "w-pla", startedAt: at(3) })];
    const r = pickWeeklyClips([...earlier, ...thisWeek], { seed: 1, week: WEEK, newlyOpened: { "w-pla": opened } });
    expect(r.clips.map((c) => c.reason)).toEqual(["control"]);
    expect(r.considered).toBe(2);
    // the first attempts themselves are only "first" in the week they happened
    const then = pickWeeklyClips([...earlier, ...thisWeek], { seed: 1, week: { from: at(-14), to: at(-7) }, newlyOpened: { "w-pla": opened } });
    expect(then.clips.filter((c) => c.reason === "firstAttemptNewWord")).toHaveLength(3);
  });

  it("leaves mock (demo-mode) records out unless asked", () => {
    const records = [rec({ id: "demo", source: "mock", rating: "notLike", pass: { word: false } }), rec({ id: "dev", rating: "notLike", pass: { word: false } })];
    expect(pickWeeklyClips(records, { seed: 1 }).clips.map((c) => c.recordId)).toEqual(["dev"]);
    expect(pickWeeklyClips(records, { seed: 1, includeMock: true }).clips.map((c) => c.recordId).sort()).toEqual(["demo", "dev"]);
  });

  it("only looks at the given week and child", () => {
    const records = [
      rec({ id: "in", rating: "notLike", pass: { word: false }, startedAt: at(3) }),
      rec({ id: "lastWeek", rating: "notLike", pass: { word: false }, startedAt: at(-1) }),
      rec({ id: "nextWeek", rating: "notLike", pass: { word: false }, startedAt: at(7) }),
      rec({ id: "otherChild", childId: "C-TEST-02", rating: "notLike", pass: { word: false }, startedAt: at(3) }),
    ];
    const r = pickWeeklyClips(records, { seed: 1, week: WEEK, childId: "C-TEST-01" });
    expect(r.clips.map((c) => c.recordId)).toEqual(["in"]);
    expect(r.considered).toBe(1);
  });
});
