import { describe, expect, it } from "vitest";
import { LAB_DISCLAIMER, NOT_PASSED_TITLE, reasonLines, verdict } from "./copy";
import { DEFAULT_CRITERIA } from "./protocol";
import type { LabSummary } from "./summary";

const spread = { n: 3, mean: 20, sd: 1, range: 2, min: 19, max: 21 };

function summary(passed: boolean, source: LabSummary["source"], reasons: LabSummary["reasons"] = []): LabSummary {
  return { criteria: DEFAULT_CRITERIA, takes: [], fittings: [], oral: spread, nasal: spread, passed, reasons, source };
}

describe("lab wording", () => {
  it("shows the required research-prototype line word for word", () => {
    expect(LAB_DISCLAIMER).toBe("ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา");
  });

  it("anything short of a pass says calmly: not passed, do not use with children", () => {
    expect(NOT_PASSED_TITLE).toBe("ยังไม่ผ่าน · ห้ามใช้กับเด็ก");
    for (const src of ["demo", "device", "mixed", "none"] as const) {
      const v = verdict(summary(false, src, [{ code: "missing-takes", fittings: [2] }]));
      expect(v.tone).toBe("hold");
      expect(v.title).toBe(NOT_PASSED_TITLE);
    }
  });

  it("a pass on demo or mixed data is labelled as demo, not as a device result", () => {
    for (const src of ["demo", "mixed"] as const) {
      const v = verdict(summary(true, src));
      expect(v.tone).toBe("demo");
      expect(v.title).toContain("เดโม");
      expect(v.note).toContain("ไม่ใช่ผลของเครื่องจริง");
    }
  });

  it("a pass on device data only says the team's criteria were met, never that the device is accurate", () => {
    const v = verdict(summary(true, "device"));
    expect(v.tone).toBe("pass");
    expect(v.title).toBe("ผ่านเกณฑ์ที่ทีมตั้งไว้");
    expect(v.note).toContain("ไม่ได้แปลว่าเครื่องแม่น");
    expect(v.note).toContain("Nasometer");
  });

  it("turns each failure reason into one plain Thai line with the numbers", () => {
    const lines = reasonLines(
      [
        { code: "missing-takes", fittings: [2, 3] },
        { code: "low-speech", fittings: [1], takes: 2 },
        { code: "separation", fittings: [1, 3] },
        { code: "spread", type: "oral", sd: 7.25 },
      ],
      DEFAULT_CRITERIA,
    );
    expect(lines).toEqual([
      "ยังอัดไม่ครบในรอบที่ 2, 3",
      "มี 2 ครั้งอัดที่จับเสียงพูดได้น้อยกว่า 20 เฟรม (รอบที่ 1) ให้อัดใหม่",
      "ประโยคเสียงนาสิกกับประโยคไม่มีเสียงนาสิกห่างกันไม่ถึง 20 จุด ในรอบที่ 1, 3",
      "ค่าประโยคไม่มีเสียงนาสิกเปลี่ยนไปเมื่อใส่เครื่องใหม่: SD 7.3 เกิน 5",
    ]);
  });
});
