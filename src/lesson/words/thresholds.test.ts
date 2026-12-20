import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN, PLAN_LIMITS } from "../../data/plan";
import { labelWord } from "./thaiSyllable";
import { clampOral, DEFAULT_VOWEL_OFFSETS, dominantVowelClass, thresholdFor, wordOffset } from "./thresholds";
import { getItem, thresholdForId, WORD_BANK } from "./wordBank";

const item = (id: string) => {
  const w = getItem(id);
  if (!w) throw new Error(id);
  return w;
};

describe("vowel offsets (prototype defaults)", () => {
  it("open < mid < close; no vowel = 0", () => {
    expect(DEFAULT_VOWEL_OFFSETS.open).toBe(0);
    expect(DEFAULT_VOWEL_OFFSETS.mid).toBeGreaterThan(DEFAULT_VOWEL_OFFSETS.open);
    expect(DEFAULT_VOWEL_OFFSETS.close).toBeGreaterThan(DEFAULT_VOWEL_OFFSETS.mid);
    expect(DEFAULT_VOWEL_OFFSETS.none).toBe(0);
  });

  it("a word's offset is the rounded mean over its voiced syllables", () => {
    expect(wordOffset(labelWord("ปา"))).toBe(0);
    expect(wordOffset(labelWord("ปี"))).toBe(6);
    expect(wordOffset(labelWord("ตะ-ปู"))).toBe(3); // (0 + 6) / 2
    expect(wordOffset(labelWord("ปลา-ไป-ทะ-เล"))).toBe(1); // (0 + 0 + 0 + 3) / 4 = 0.75
    expect(wordOffset(labelWord("ปฺ-ปฺ"))).toBe(0);
  });

  it("dominant vowel class: most frequent, ties to the closer vowel", () => {
    expect(dominantVowelClass(labelWord("ตุ๊ก-ตา"))).toBe("close");
    expect(dominantVowelClass(labelWord("ปลา-ไป-ทะ-เล"))).toBe("open");
    expect(dominantVowelClass(labelWord("ปฺ"))).toBe("none");
  });
});

describe("thresholdFor: per-word thresholds #6 can use", () => {
  it("oral open-vowel word: the plan's oral threshold as is", () => {
    const t = thresholdFor(item("p-syl-aa"));
    expect(t).toEqual({
      itemId: "p-syl-aa",
      criterion: "oral-nasalance",
      oralAtLeast: DEFAULT_PLAN.oralThreshold,
      maxNasalance: 100 - DEFAULT_PLAN.oralThreshold,
      offset: 0,
      source: "default",
    });
  });

  it("อี / อู syllables allow more nasalance than อา with the same consonant", () => {
    const a = thresholdFor(item("t-syl-aa"));
    const i = thresholdFor(item("t-syl-ii"));
    const u = thresholdFor(item("t-syl-uu"));
    expect(i.maxNasalance!).toBeGreaterThan(a.maxNasalance!);
    expect(u.maxNasalance!).toBeGreaterThan(a.maxNasalance!);
    expect(i.oralAtLeast).toBe(DEFAULT_PLAN.oralThreshold - DEFAULT_VOWEL_OFFSETS.close);
  });

  it("follows the child's plan base threshold", () => {
    expect(thresholdFor(item("p-syl-ii"), { baseOralThreshold: 80 }).oralAtLeast).toBe(74);
  });

  it("the therapist can change the vowel offsets", () => {
    expect(thresholdFor(item("p-syl-ii"), { offsets: { close: 10 } }).oralAtLeast).toBe(DEFAULT_PLAN.oralThreshold - 10);
  });

  it("a therapist override per item always wins and is marked as the therapist's", () => {
    const t = thresholdFor(item("p-syl-ii"), { overrides: { "p-syl-ii": 82 } });
    expect(t).toMatchObject({ criterion: "oral-nasalance", oralAtLeast: 82, maxNasalance: 18, source: "therapist" });
    // also on a nasal item: the therapist decides
    expect(thresholdFor(item("s-mixed-orange"), { overrides: { "s-mixed-orange": 55 } })).toMatchObject({ oralAtLeast: 55, source: "therapist" });
  });

  it("values stay inside the plan limits", () => {
    const { min, max } = PLAN_LIMITS.oralThreshold;
    expect(thresholdFor(item("p-syl-ii"), { baseOralThreshold: 52 }).oralAtLeast).toBe(min);
    expect(thresholdFor(item("p-syl-aa"), { overrides: { "p-syl-aa": 120 } }).oralAtLeast).toBe(max);
    expect(clampOral(70.4)).toBe(70);
  });

  it("nasal (mixed) items get no automatic oral criterion — only what the therapist sets", () => {
    const t = thresholdFor(item("p-mixed-goldfish"));
    expect(t).toMatchObject({ criterion: "therapist-only", oralAtLeast: null, maxNasalance: null, source: "default" });
  });

  it("isolated voiceless sounds (rung 1) are judged by nasal airflow, not nasalance — no automatic % criterion", () => {
    for (const w of WORD_BANK.filter((x) => x.rung === 1)) {
      expect(thresholdFor(w)).toMatchObject({ criterion: "nasal-airflow", oralAtLeast: null, maxNasalance: null });
    }
  });

  it("every oral voiced item in the bank gets a criterion inside the plan limits", () => {
    for (const w of WORD_BANK.filter((x) => !x.nasal && x.rung > 1)) {
      const t = thresholdFor(w);
      expect(t.criterion, w.id).toBe("oral-nasalance");
      expect(t.oralAtLeast!).toBeGreaterThanOrEqual(PLAN_LIMITS.oralThreshold.min);
      expect(t.oralAtLeast!).toBeLessThanOrEqual(PLAN_LIMITS.oralThreshold.max);
      expect(t.offset).toBe(w.thresholdOffset);
    }
  });

  it("thresholdForId: the same by id, null for an unknown id", () => {
    expect(thresholdForId("p-syl-ii", { baseOralThreshold: 80 })).toEqual(thresholdFor(item("p-syl-ii"), { baseOralThreshold: 80 }));
    expect(thresholdForId("nope")).toBeNull();
  });
});
