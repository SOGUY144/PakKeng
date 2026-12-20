import { describe, expect, it } from "vitest";
import { getItem, TARGETS, WORD_BANK } from "../words/wordBank";
import { isUntrained, PROBE_RULES, weeklyProbe } from "./probe";

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("weekly probe: untrained words, no visual cues (brief 4.7)", () => {
  it("runs with no visual cues and no reward between attempts; it is not practice", () => {
    const p = weeklyProbe({ practisedItemIds: [] });
    expect(p.rules).toEqual(PROBE_RULES);
    expect(PROBE_RULES).toMatchObject({ cueMode: "none", liveFeedback: false, summary: false, animationBetweenAttempts: false, countsAsPractice: false });
  });

  it("with nothing practised, picks one word per target, oral only, rung 3 by default", () => {
    const p = weeklyProbe({ practisedItemIds: [] });
    expect(p.items).toHaveLength(TARGETS.length);
    expect(p.items.map((w) => w.target)).toEqual([...TARGETS]);
    expect(p.items.every((w) => w.rung === 3 && !w.nasal)).toBe(true);
    expect(p.shortBy).toBe(0);
  });

  it("never picks a practised word", () => {
    const practised = ["p-word-fish", "t-word-turtle", "k-word-chicken", "s-word-tiger", "ch-word-outfit", "f-word-fire"];
    const p = weeklyProbe({ practisedItemIds: practised });
    for (const id of practised) expect(ids(p.items)).not.toContain(id);
    expect(p.items).toHaveLength(6);
  });

  it("a word practised inside a sentence counts as practised (เสือใส่เสื้อ → เสือ and เสื้อ are not untrained)", () => {
    const p = weeklyProbe({ practisedItemIds: ["s-sent-tiger-shirt"], targets: ["ส"], size: 5 });
    expect(ids(p.items)).not.toContain("s-word-tiger");
    expect(ids(p.items)).not.toContain("s-word-shirt");
    expect(ids(p.items)).toEqual(["s-word-pineapple", "s-word-soup", "s-word-pavilion"]);
    expect(p.shortBy).toBe(2);
  });

  it("practising a syllable (ตา) does not make a longer word with it (ตุ๊กตา) trained", () => {
    expect(isUntrained(getItem("t-word-doll")!, [getItem("t-syl-aa")!])).toBe(true);
    expect(isUntrained(getItem("t-word-doll")!, [getItem("t-word-doll")!])).toBe(false);
  });

  it("the same sounds with another tone count as the same word (ปา practised → ป้า is not untrained)", () => {
    const pa = getItem("p-syl-aa")!;
    const fake = { ...pa, id: "x-paa", text: "ป้า" };
    expect(isUntrained(fake, [pa])).toBe(false);
  });

  it("is deterministic and stable week to week while the practised list stays the same", () => {
    const a = weeklyProbe({ practisedItemIds: ["p-word-fish"] });
    const b = weeklyProbe({ practisedItemIds: ["p-word-fish"] });
    expect(ids(a.items)).toEqual(ids(b.items));
  });

  it("balances across targets round-robin when asked for more than one per target", () => {
    const p = weeklyProbe({ practisedItemIds: [], targets: ["ป", "ต"], size: 4 });
    expect(p.items.map((w) => w.target)).toEqual(["ป", "ต", "ป", "ต"]);
  });

  it("can probe sentences too, and tells when there are not enough untrained items", () => {
    const p = weeklyProbe({ practisedItemIds: [], rungs: [4], size: 20 });
    expect(p.items.every((w) => w.rung === 4)).toBe(true);
    expect(p.items).toHaveLength(WORD_BANK.filter((w) => w.rung === 4 && !w.nasal).length);
    expect(p.shortBy).toBe(20 - p.items.length);
  });

  it("unknown practised ids are ignored", () => {
    expect(ids(weeklyProbe({ practisedItemIds: ["gone"] }).items)).toEqual(ids(weeklyProbe({ practisedItemIds: [] }).items));
  });
});
