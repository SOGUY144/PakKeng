import { describe, expect, it } from "vitest";
import { getItem, TARGETS, WORD_BANK } from "../words/wordBank";
import { easierItem, firstLevelItems, ladderFor, RUNG_LABEL, RUNGS } from "./ladder";

describe("ladder: sound → syllable → word → sentence per target (brief 4.7)", () => {
  it("rungs are labelled in Thai in the brief's order", () => {
    expect(RUNGS).toEqual([1, 2, 3, 4]);
    expect(RUNGS.map((r) => RUNG_LABEL[r])).toEqual(["เสียงเดี่ยว", "พยางค์", "คำ", "ประโยค"]);
  });

  it("every target has all 4 rungs, each non-empty, in rising order", () => {
    for (const t of TARGETS) {
      const ladder = ladderFor(t);
      expect(ladder.map((s) => s.rung)).toEqual([1, 2, 3, 4]);
      for (const step of ladder) {
        expect(step.items.length, `${t} ${step.rung}`).toBeGreaterThan(0);
        for (const w of step.items) {
          expect(w.target).toBe(t);
          expect(w.rung).toBe(step.rung);
        }
      }
    }
  });

  it("by default the ladder is oral only; mixed (nasal) words come only when the therapist allows them", () => {
    for (const t of TARGETS) {
      expect(ladderFor(t).flatMap((s) => s.items).some((w) => w.nasal)).toBe(false);
      const withMixed = ladderFor(t, { includeNasal: true }).flatMap((s) => s.items);
      expect(withMixed.some((w) => w.nasal)).toBe(true);
      expect(withMixed.filter((w) => w.nasal).every((w) => w.rung >= 3)).toBe(true);
    }
  });

  it("the first level for home is rung 1 of every target and has no nasal sound", () => {
    const first = firstLevelItems();
    expect(new Set(first.map((w) => w.target))).toEqual(new Set(TARGETS));
    expect(first.every((w) => w.rung === 1 && !w.nasal)).toBe(true);
  });
});

describe("easierItem(itemId): one rung back, same target", () => {
  it("steps back exactly one rung and keeps the target, for every item above rung 1", () => {
    for (const w of WORD_BANK.filter((x) => x.rung > 1)) {
      const e = easierItem(w.id);
      expect(e, w.id).not.toBeNull();
      expect(e!.rung, w.id).toBe(w.rung - 1);
      expect(e!.target, w.id).toBe(w.target);
    }
  });

  it("never steps down into a nasal context", () => {
    for (const w of WORD_BANK.filter((x) => x.rung > 1)) expect(easierItem(w.id)!.nasal, w.id).toBe(false);
  });

  it("rung 1 has nothing easier; unknown ids give null", () => {
    expect(easierItem("p-sound")).toBeNull();
    expect(easierItem("p-sound-x3")).toBeNull();
    expect(easierItem("does-not-exist")).toBeNull();
  });

  it("a sentence steps back to a word it contains (longest first)", () => {
    expect(easierItem("p-sent-close-door")!.id).toBe("p-word-door");
    expect(easierItem("s-sent-tiger-shirt")!.id).toBe("s-word-tiger");
    expect(easierItem("f-sent-torch-fell")!.id).toBe("f-word-torch");
    expect(easierItem("t-sent-turtle-market")!.id).toBe("t-word-market");
  });

  it("a word steps back to the syllable with the same vowel on the target, else the same vowel class", () => {
    expect(easierItem("p-word-fish")!.id).toBe("p-syl-aa"); // ปลา → ปา
    expect(easierItem("ch-word-cheese")!.id).toBe("ch-syl-ii"); // ชีส → ชี
    expect(easierItem("ch-word-outfit")!.id).toBe("ch-syl-uu"); // ชุด (อุ, close) → ชู (close)
    expect(easierItem("p-mixed-goldfish")!.id).toBe("p-syl-aa"); // ปลาทอง → ปา (oral)
  });

  it("a sentence with no contained word uses the target syllable's vowel class", () => {
    // ช่วย-เช็ด-โต๊ะ: first ช syllable is ช่วย (อัว, close) → the first close-vowel ช word, ชุด
    expect(easierItem("ch-sent-wipe-table")!.id).toBe("ch-word-outfit");
  });

  it("a syllable steps back to the single isolated sound", () => {
    expect(easierItem("k-syl-ii")!.id).toBe("k-sound");
  });

  it("is deterministic", () => {
    for (const w of WORD_BANK) expect(easierItem(w.id)?.id).toBe(easierItem(w.id)?.id);
  });

  it("works with a restricted bank (e.g. only the words in a child's plan)", () => {
    const bank = WORD_BANK.filter((w) => w.id !== "p-word-door");
    expect(easierItem("p-sent-close-door", bank)!.rung).toBe(3);
    expect(easierItem("p-sent-close-door", bank)!.id).not.toBe("p-word-door");
    expect(getItem("p-word-door")).toBeDefined();
  });
});
