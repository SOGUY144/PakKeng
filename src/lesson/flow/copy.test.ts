import { describe, expect, it } from "vitest";
import {
  AI_VOICE_WARNING,
  CELEBRATE_COPY,
  HINT_COPY,
  PARENT_NO_RATING_LABEL,
  PARENT_RATING_LABEL,
  STEP_BACK_COPY,
  VALUES_ONLY_COPY,
  clusterNote,
} from "./copy";

const childFacing = [...Object.values(HINT_COPY), CELEBRATE_COPY, VALUES_ONLY_COPY, STEP_BACK_COPY];
const parentFacing = [...Object.values(PARENT_RATING_LABEL), PARENT_NO_RATING_LABEL, clusterNote("ปลา") ?? ""];

describe("lesson copy keeps the wording rules", () => {
  it("never says ผิด to the child or the parent", () => {
    for (const s of [...childFacing, ...parentFacing]) expect(s).not.toContain("ผิด");
  });

  it("parent buttons say เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง, never ถูก/ผิด", () => {
    expect(PARENT_RATING_LABEL).toEqual({ like: "เหมือนตัวอย่าง", notLike: "ไม่เหมือนตัวอย่าง" });
    for (const s of parentFacing) expect(s).not.toContain("ถูก");
  });

  it("has one hint line for every hint reason", () => {
    expect(Object.keys(HINT_COPY).sort()).toEqual([
      "nasalAirLeak",
      "nasalResonanceHigh",
      "nasalResonanceLow",
      "noSignal",
      "parentNotLike",
      "tooLoud",
      "tooQuiet",
    ]);
  });

  it("flags AI example voices with the exact warning from the brief", () => {
    expect(AI_VOICE_WARNING).toBe("เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน");
  });
});

describe("clusterNote", () => {
  it("tells the parent that ปา for ปลา counts as like the example", () => {
    expect(clusterNote("ปลา")).toBe("ถ้าน้องพูด “ปา” แทน “ปลา” ก็นับว่าเหมือนตัวอย่าง");
  });

  it("is null for words without a droppable cluster, or when the word bank accepts no other form", () => {
    expect(clusterNote("ปู")).toBeNull();
    expect(clusterNote("ปลา", [])).toBeNull();
    expect(clusterNote("พลัง", ["พลัง"])).toBeNull();
  });
});
