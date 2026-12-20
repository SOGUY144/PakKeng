import { describe, expect, it } from "vitest";
import { labelWord, NASAL_LETTERS } from "./thaiSyllable";
import { getItem, RAW_WORD_BANK, TARGET_INFO, TARGETS, WORD_BANK, type Rung } from "./wordBank";

const RUNGS: Rung[] = [1, 2, 3, 4];

describe("word bank size and shape (brief 4.6/4.7)", () => {
  it("has at least 60 items across the 4 rungs", () => {
    expect(WORD_BANK.length).toBeGreaterThanOrEqual(60);
    for (const r of RUNGS) expect(WORD_BANK.filter((w) => w.rung === r).length).toBeGreaterThan(0);
  });

  it("every target consonant has a full ladder of ORAL items: sound → syllable → word → sentence", () => {
    for (const t of TARGETS) {
      for (const r of RUNGS) {
        const oral = WORD_BANK.filter((w) => w.target === t && w.rung === r && !w.nasal);
        expect(oral.length, `${t} rung ${r}`).toBeGreaterThanOrEqual(r === 1 ? 1 : 2);
      }
    }
  });

  it("ids are unique, stable and lowercase", () => {
    const ids = WORD_BANK.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z0-9]+)+$/);
  });

  it("every item has text, a syllable split, a picture hint and a rung", () => {
    for (const w of WORD_BANK) {
      expect(w.text.trim()).not.toBe("");
      expect(w.syllables.length).toBeGreaterThan(0);
      expect(w.split).toBe(w.syllables.join("-"));
      expect(w.pic).toMatch(/\p{Extended_Pictographic}/u);
      expect(RUNGS).toContain(w.rung);
    }
  });

  it("the rung matches the size: 1 = one bare sound (no vowel), 2 = one syllable, 3 = word, 4 = several words", () => {
    for (const w of WORD_BANK) {
      if (w.rung === 1) expect(w.label.syllables.every((s) => s.vowel === "none"), w.id).toBe(true);
      if (w.rung === 2) expect(w.syllables, w.id).toHaveLength(1);
      if (w.rung >= 2) expect(w.label.syllables.every((s) => s.vowel !== "none"), w.id).toBe(true);
      if (w.rung === 4) expect(w.syllables.length, w.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("the target consonant is really there: some syllable starts with the target sound", () => {
    for (const w of WORD_BANK) {
      const sound = TARGET_INFO[w.target].sound;
      expect(w.label.syllables.some((s) => s.initial.sound === sound), w.id).toBe(true);
    }
  });

  it("the target consonants are high-pressure oral consonants", () => {
    for (const w of WORD_BANK) expect(w.pressure, w.id).toBe("high");
    for (const w of WORD_BANK) expect(w.pressureLoad, w.id).toBeGreaterThanOrEqual(1);
  });
});

describe("nasal flags are computed, and hand-written labels agree with the labeller", () => {
  it("each raw item's hand-written oral/nasal label equals the labeller", () => {
    for (const raw of RAW_WORD_BANK) {
      expect(labelWord(raw.say).nasal, `${raw.id} ${raw.say}`).toBe(!raw.oral);
    }
  });

  it("each item's flags are exactly the labeller's (nothing typed by hand)", () => {
    for (const w of WORD_BANK) {
      const l = labelWord(w.syllables);
      expect({ nasal: w.nasal, i: w.nasalInitial, v: w.nasalVowel, f: w.nasalFinal, d: w.dialectNasal }, w.id).toEqual({
        nasal: l.nasal,
        i: l.nasalInitial,
        v: l.nasalVowel,
        f: l.nasalFinal,
        d: l.dialectNasal,
      });
    }
  });

  it("the mixed (nasal) items are labelled nasal and are never in rung 1 or 2", () => {
    const mixed = WORD_BANK.filter((w) => w.nasal);
    expect(mixed.length).toBeGreaterThan(0);
    for (const w of mixed) expect(w.rung, w.id).toBeGreaterThanOrEqual(3);
  });
});

describe("brief 4.6: the first level has no nasal sound anywhere", () => {
  const rung1 = WORD_BANK.filter((w) => w.rung === 1);

  it("rung 1 (first level for home): zero nasal sounds in any syllable, any position", () => {
    expect(rung1.length).toBeGreaterThanOrEqual(TARGETS.length);
    for (const w of rung1) {
      expect(w.nasal, w.id).toBe(false);
      for (const s of w.label.syllables) {
        expect([s.nasalInitial, s.nasalVowel, s.nasalFinal, s.dialectNasal], `${w.id} ${s.syllable}`).toEqual([false, false, false, false]);
      }
    }
  });

  it("rung 1 and every oral item spell no nasal letter at all (ม น ง ญ ณ ำ), even a silent one", () => {
    for (const w of WORD_BANK.filter((x) => x.rung === 1 || !x.nasal)) {
      expect(NASAL_LETTERS.test(w.text), `${w.id} text ${w.text}`).toBe(false);
      expect(NASAL_LETTERS.test(w.split), `${w.id} split ${w.split}`).toBe(false);
    }
  });

  it("every oral item: no nasal initial, no อำ, no nasal final in any syllable", () => {
    for (const w of WORD_BANK.filter((x) => !x.nasal)) {
      for (const s of w.label.syllables) {
        expect(s.nasal, `${w.id} ${s.syllable}`).toBe(false);
        expect(["m", "n", "ng"]).not.toContain(s.final);
      }
    }
  });
});

describe("vowel class → default per-word threshold offset", () => {
  it("syllables with อี / อู get a larger nasalance allowance than อา (same consonant)", () => {
    for (const t of TARGETS) {
      const by = (v: string) => WORD_BANK.find((w) => w.target === t && w.rung === 2 && w.label.syllables[0].vowel === v);
      const a = by("อา");
      const i = by("อี");
      const u = by("อู");
      expect(a && i && u, t).toBeTruthy();
      expect(i!.thresholdOffset).toBeGreaterThan(a!.thresholdOffset);
      expect(u!.thresholdOffset).toBeGreaterThan(a!.thresholdOffset);
      expect(a!.vowelClass).toBe("open");
      expect(i!.vowelClass).toBe("close");
    }
  });

  it("isolated sounds have no vowel: offset 0, vowel class none", () => {
    for (const w of WORD_BANK.filter((x) => x.rung === 1)) {
      expect(w.vowelClass).toBe("none");
      expect(w.thresholdOffset).toBe(0);
    }
  });
});

describe("no blowing activity is presented as speech practice (brief 4.7)", () => {
  it("no item asks to blow or uses a blowing picture", () => {
    for (const w of WORD_BANK) {
      expect(w.text + w.split + (w.note ?? ""), w.id).not.toMatch(/เป่า/);
      expect(w.pic, w.id).not.toMatch(/🌬|💨|🎈|🕯|🎂|🫧|🪁/u);
    }
  });
});

describe("lookup", () => {
  it("getItem finds by id and returns undefined for unknown ids", () => {
    expect(getItem("p-word-fish")?.text).toBe("ปลา");
    expect(getItem("nope")).toBeUndefined();
  });

  it("brief examples are in the bank and labelled as expected", () => {
    expect(getItem("t-word-market")).toMatchObject({ text: "ตลาด", split: "ตะ-หลาด", nasal: false });
    expect(getItem("ch-word-chalk")).toMatchObject({ text: "ชอล์ก", nasal: false });
    expect(getItem("s-mixed-orange")).toMatchObject({ text: "ส้ม", nasal: true, nasalFinal: true });
  });
});
