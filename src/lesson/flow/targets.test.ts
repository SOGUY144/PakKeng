import { describe, expect, it } from "vitest";
import { clusterFreeForm, hasDroppableCluster, normalizeThai, parentHeardOptions, sameTarget, targetKey } from "./targets";

describe("clusterFreeForm: Thai ล/ร clusters that everyday speech drops", () => {
  it.each([
    ["ปลา", "ปา"],
    ["เปล่า", "เป่า"],
    ["ไกล", "ไก"],
    ["ใคร", "ใค"],
    ["ครู", "คู"],
    ["กล้วย", "ก้วย"],
    ["ประตู", "ปะตู"],
    ["แปรง", "แปง"],
    ["ตรง", "ตง"],
    ["กลม", "กม"],
    ["ปลอม", "ปอม"],
    ["พระ", "พะ"],
    ["ขลุ่ย", "ขุ่ย"],
    ["เพลง", "เพง"],
    ["ผลัก", "ผัก"],
    ["ปลาทู", "ปาทู"],
  ])("%s → %s", (word, free) => {
    expect(clusterFreeForm(word)).toBe(free);
    expect(hasDroppableCluster(word)).toBe(true);
  });

  it.each([
    ["ปา", "no cluster at all"],
    ["ปู", "no cluster at all"],
    ["ผล", "ล is the final consonant (/phon/)"],
    ["พร", "ร is the final consonant (/phon/)"],
    ["ผลไม้", "ล closes ผล before the next syllable's leading vowel"],
    ["ตลาด", "ตล is never a true cluster in Thai (/ta.laat/)"],
    ["ทราย", "ทร reads as ซ: nothing is dropped"],
    ["จริง", "จร: ร is silent already"],
    ["สร้าง", "สร: ร is silent already"],
    ["กรรม", "รร (ร หัน) is a vowel, not a cluster"],
    ["จันทร์", "ร์ is cancelled by the thanthakhat"],
    ["ขวา", "ว clusters are not covered (dropping ว makes ขา, another word)"],
  ])("%s stays as it is (%s)", (word) => {
    expect(clusterFreeForm(word)).toBe(word);
    expect(hasDroppableCluster(word)).toBe(false);
  });
});

describe("normalizeThai", () => {
  const ZWSP = String.fromCodePoint(0x200b);
  const NIKHAHIT = String.fromCodePoint(0x0e4d);
  it("removes spaces and zero-width characters and unifies the split sara am", () => {
    expect(normalizeThai(` ป ลา${ZWSP} `)).toBe("ปลา");
    expect(normalizeThai(`ข${NIKHAHIT}า`)).toBe("ขำ");
  });
});

describe("sameTarget: a dropped ล/ร is the same target", () => {
  it("ปลา said as ปา is the same target (Thai speakers say ปลา as ปา)", () => {
    expect(sameTarget("ปลา", "ปา")).toBe(true);
    expect(targetKey("ปลา")).toBe(targetKey("ปา"));
  });

  it("accepts the full form, the cluster-less form and partial drops of a two-cluster word", () => {
    expect(sameTarget("ปลา", "ปลา")).toBe(true);
    expect(sameTarget("ประแปรง", "ปะแปง")).toBe(true);
    expect(sameTarget("ประแปรง", "ประแปง")).toBe(true);
    expect(sameTarget("ประแปรง", "ปะแปรง")).toBe(true);
  });

  it("is not fooled by spaces or the split sara am", () => {
    expect(sameTarget("กล้วย", " ก้ วย ")).toBe(true);
  });

  it("does not accept other changes to the word", () => {
    expect(sameTarget("ปลา", "ปู")).toBe(false);
    expect(sameTarget("ปลา", "ลา")).toBe(false); // the initial ป is the target sound: dropping it is not a cluster drop
    expect(sameTarget("ปลา", "อา")).toBe(false); // glottal substitution of ป must stay visible
    expect(sameTarget("ปลา", "")).toBe(false);
    expect(sameTarget("ขวา", "ขา")).toBe(false);
  });

  it("uses the word bank's explicit forms instead of the heuristic when given", () => {
    // the heuristic misses nothing here, but the word bank may list only what the therapist accepts
    expect(sameTarget("ปลา", "ปา", ["ปา"])).toBe(true);
    expect(sameTarget("ปลา", "ปา", [])).toBe(false);
    // ...and can fix a heuristic false positive: พลัง is /pha.lang/, so พัง is not the same word
    expect(sameTarget("พลัง", "พัง")).toBe(true);
    expect(sameTarget("พลัง", "พัง", [])).toBe(false);
    expect(sameTarget("พลัง", "พลัง", [])).toBe(true);
  });
});

describe("parentHeardOptions", () => {
  it("offers the word and its cluster-less form once each", () => {
    expect(parentHeardOptions("ปลา")).toEqual(["ปลา", "ปา"]);
    expect(parentHeardOptions("ปู")).toEqual(["ปู"]);
    expect(parentHeardOptions("พลัง", [])).toEqual(["พลัง"]);
    expect(parentHeardOptions("ปลา", ["ปา", "ปา"])).toEqual(["ปลา", "ปา"]);
  });
});
