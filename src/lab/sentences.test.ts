import { describe, expect, it } from "vitest";
import { LAB_SENTENCES, NASAL_HEAVY_MIN_SHARE, NASAL_HEAVY_MIN_UNITS, sentenceById, sentencesFor } from "./sentences";
import { isOralOnly, nasalStats, oralIssues } from "./thaiNasal";

const oral = LAB_SENTENCES.filter((s) => s.type === "oral");
const nasal = LAB_SENTENCES.filter((s) => s.type === "nasal");

describe("lab sentence sets", () => {
  it("ships at least 6 sentences of each type, with unique ids and texts", () => {
    expect(oral.length).toBeGreaterThanOrEqual(6);
    expect(nasal.length).toBeGreaterThanOrEqual(6);
    expect(new Set(LAB_SENTENCES.map((s) => s.id)).size).toBe(LAB_SENTENCES.length);
    expect(new Set(LAB_SENTENCES.map((s) => s.text)).size).toBe(LAB_SENTENCES.length);
  });

  it.each(oral.map((s) => [s.id, s.text]))("oral sentence %s “%s” has no nasal sound anywhere", (_id, text) => {
    expect(oralIssues(text)).toEqual([]);
  });

  it.each(nasal.map((s) => [s.id, s.text]))("nasal sentence %s “%s” is clearly nasal-heavy", (_id, text) => {
    const st = nasalStats(text);
    expect(isOralOnly(text)).toBe(false);
    expect(st.nasal).toBeGreaterThanOrEqual(NASAL_HEAVY_MIN_UNITS);
    expect(st.share).toBeGreaterThanOrEqual(NASAL_HEAVY_MIN_SHARE);
  });

  it("the nasal-heavy bar is a real bar: everyday mixed sentences do not reach it", () => {
    for (const mixed of ["พ่อขับรถไปทำงาน", "เด็กกินข้าวกับไข่"]) {
      expect(nasalStats(mixed).share).toBeLessThan(NASAL_HEAVY_MIN_SHARE);
    }
  });

  it("picks the first k sentences of a type, and finds a sentence by id", () => {
    const two = sentencesFor("oral", 2);
    expect(two.map((s) => s.id)).toEqual([oral[0].id, oral[1].id]);
    expect(sentencesFor("nasal", 99)).toHaveLength(nasal.length);
    expect(sentenceById(nasal[2].id)?.text).toBe(nasal[2].text);
    expect(sentenceById("nope")).toBeNull();
  });
});
