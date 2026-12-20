import { describe, expect, it } from "vitest";
import { isOralOnly, nasalStats, oralIssues } from "./thaiNasal";

describe("oral-only checker (no nasal sound anywhere in the sentence)", () => {
  it("accepts plain oral words, including ร/ล as initials and clusters", () => {
    for (const w of ["ปู่ไปตกปลา", "เรือ", "ไร่", "เลย", "ทะเล", "เปลือกหอย", "กะเพรา", "ตลาด", "เด็ก ๆ", "กีฬา", "ไร", "ไล"]) {
      expect(oralIssues(w), w).toEqual([]);
      expect(isOralOnly(w), w).toBe(true);
    }
  });

  it("flags every nasal consonant ม น ง ญ ณ wherever it sits", () => {
    expect(oralIssues("มา")).toEqual([{ index: 0, char: "ม", kind: "nasal-consonant" }]);
    expect(oralIssues("นก")[0]).toMatchObject({ char: "น", kind: "nasal-consonant" });
    expect(oralIssues("งู")[0]).toMatchObject({ char: "ง", kind: "nasal-consonant" });
    expect(oralIssues("หญ้า")[0]).toMatchObject({ index: 1, char: "ญ" });
    expect(oralIssues("คุณ")[0]).toMatchObject({ index: 2, char: "ณ" });
    // final position too: "บ้าน", "ตาม"
    expect(isOralOnly("บ้าน")).toBe(false);
    expect(isOralOnly("ตาม")).toBe(false);
  });

  it("flags the vowel อำ (also written as nikhahit + า)", () => {
    expect(oralIssues("ทำ")).toEqual([{ index: 1, char: "ำ", kind: "am-vowel" }]);
    expect(oralIssues("ทํา")[0]).toMatchObject({ kind: "am-vowel" });
  });

  it("flags ร ล ฬ that end a syllable (they sound /n/)", () => {
    expect(oralIssues("การ")).toEqual([{ index: 2, char: "ร", kind: "nasal-final" }]);
    expect(oralIssues("อาหาร")).toEqual([{ index: 4, char: "ร", kind: "nasal-final" }]);
    expect(oralIssues("ปลาวาฬ")).toEqual([{ index: 5, char: "ฬ", kind: "nasal-final" }]);
    expect(oralIssues("ศีล")[0]).toMatchObject({ char: "ล", kind: "nasal-final" });
    // ร final followed by the next word's อ: "การออก" (/kaan ʔɔɔk/)
    expect(oralIssues("การออก")[0]).toMatchObject({ index: 2, kind: "nasal-final" });
    // รร = /an/
    expect(isOralOnly("สรรพ")).toBe(false);
  });

  it("is conservative: an ร/ล it cannot place as an initial is flagged (safe side)", () => {
    // "ใคร" and "รถ" are oral, but the rule cannot tell them from a final, so they stay out of oral sentences
    expect(isOralOnly("ใคร")).toBe(false);
    expect(isOralOnly("รถ")).toBe(false);
  });

  it("rejects digits, Latin letters and silent/abbreviation marks (they hide how a word is read)", () => {
    expect(oralIssues("2")[0]).toMatchObject({ kind: "unsupported" });
    expect(oralIssues("๒")[0]).toMatchObject({ kind: "unsupported" });
    expect(oralIssues("ok")[0]).toMatchObject({ kind: "unsupported" });
    expect(oralIssues("การ์ด").some((i) => i.kind === "unsupported")).toBe(true);
    expect(oralIssues("กรุงเทพฯ").some((i) => i.kind === "unsupported")).toBe(true);
  });

  it("allows spaces, ๆ and plain punctuation", () => {
    expect(isOralOnly("เด็ก ๆ ไปเที่ยวทะเล!")).toBe(true);
  });
});

describe("nasal share (how nasal-heavy a sentence is)", () => {
  it("counts nasal consonants, อำ and /n/ finals over all consonant units", () => {
    // แม่มา: units แ-ม, ม, (า is a vowel) → consonants ม ม = 2, nasal 2
    expect(nasalStats("แม่มา")).toEqual({ nasal: 2, units: 2, share: 1 });
    // ทำนา: ท, ำ, น → units 3, nasal 2 (ำ, น)
    expect(nasalStats("ทำนา")).toEqual({ nasal: 2, units: 3, share: 2 / 3 });
    // การ: ก, ร(final) → 1 of 2
    expect(nasalStats("การ")).toEqual({ nasal: 1, units: 2, share: 0.5 });
  });

  it("is zero for an oral sentence and for empty text", () => {
    expect(nasalStats("ปู่ไปตกปลา").nasal).toBe(0);
    expect(nasalStats("")).toEqual({ nasal: 0, units: 0, share: 0 });
  });
});
