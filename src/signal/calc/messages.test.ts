import { describe, expect, it } from "vitest";
import * as calc from "./index";
import { ADULT_TEXT, CHILD_TEXT } from "./messages";

describe("wording rules", () => {
  const child = Object.values(CHILD_TEXT);
  const adult = Object.values(ADULT_TEXT).flatMap((group) => Object.values(group) as string[]);
  const all = [...child, ...adult];

  it("no message, child or adult, uses the word ผิด", () => {
    for (const s of all) expect(s).not.toContain("ผิด");
  });

  it("child messages never ask to shout or speak louder", () => {
    for (const s of child) expect(s).not.toMatch(/ตะโกน|ดัง ๆ|ดังๆ|ดังขึ้น|เสียงดังกว่า/);
  });

  it("child messages carry the brief's own phrases for the daily check and the noise baseline", () => {
    expect(CHILD_TEXT["daily.refit"]).toContain("ลองใส่เครื่องใหม่");
    expect(CHILD_TEXT["daily.congested"]).toContain("วันนี้คัดจมูกไหม");
    expect(CHILD_TEXT["baseline.roomTooLoud"]).toBe("ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ");
  });

  it("adult text is grouped per module, so the same code in two modules cannot collide", () => {
    expect(ADULT_TEXT.baseline["too-short"]).toContain("2 วินาที");
    expect(ADULT_TEXT.utterance["too-short"]).toContain("150 ms");
    // completeness per union type is checked by the compiler (Record<Union, string>); here: nothing is empty
    expect(adult.length).toBeGreaterThan(25);
    for (const s of all) expect(s.trim().length).toBeGreaterThan(5);
  });
});

describe("index", () => {
  it("re-exports the public API", () => {
    for (const name of [
      "computeBaseline",
      "BaselineCollector",
      "ActivityDetector",
      "detectActivity",
      "speechSegments",
      "utteranceNasalance",
      "nasalAirflow",
      "detectOnsets",
      "DailyCheck",
      "runDailyCheck",
      "dailyCheckConfigFromReference",
      "CHILD_TEXT",
      "ADULT_TEXT",
    ]) {
      expect(calc).toHaveProperty(name);
    }
  });
});
