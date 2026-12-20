import type { FailReason, LabSummary } from "./summary";
import type { Criteria } from "./types";

/** Required wording (brief rule): shown on the lab page, word for word. */
export const LAB_DISCLAIMER = "ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา";
/** Shown whenever the run has not passed: calm, but clear. */
export const NOT_PASSED_TITLE = "ยังไม่ผ่าน · ห้ามใช้กับเด็ก";
export const CRITERIA_NOTE = "ค่าตั้งต้นของต้นแบบ ต้องทบทวนกับทีม";

export const TYPE_LABEL = { oral: "ประโยคไม่มีเสียงนาสิก", nasal: "ประโยคเสียงนาสิกเยอะ" } as const;

/** 20 → "20", 7.25 → "7.3" */
export function fmtNum(v: number, digits = 1): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(digits);
}

export interface Verdict {
  /** hold = not passed · demo = passed on simulated data · pass = passed on device data */
  tone: "hold" | "demo" | "pass";
  title: string;
  note: string;
}

export function verdict(s: LabSummary): Verdict {
  if (!s.passed) {
    return { tone: "hold", title: NOT_PASSED_TITLE, note: "แก้ตามรายการด้านล่าง แล้วอัดใหม่หรือทดสอบใหม่ทั้งชุด" };
  }
  if (s.source !== "device") {
    return {
      tone: "demo",
      title: "ผ่านเกณฑ์ (ข้อมูลเดโม)",
      note: "ตัวเลขมาจากสัญญาณจำลอง ใช้ลองเครื่องมือเท่านั้น ไม่ใช่ผลของเครื่องจริง ต้องทดสอบกับอุปกรณ์ก่อนตัดสินใจ",
    };
  }
  return {
    tone: "pass",
    title: "ผ่านเกณฑ์ที่ทีมตั้งไว้",
    note: "ค่าแยกกันและใส่ใหม่แล้วได้ค่าใกล้เดิมตามเกณฑ์ในรอบนี้ ไม่ได้แปลว่าเครื่องแม่น เพราะยังไม่เคยเทียบกับ Nasometer",
  };
}

export function reasonLines(reasons: FailReason[], c: Criteria): string[] {
  return reasons.map((r) => {
    switch (r.code) {
      case "missing-takes":
        return `ยังอัดไม่ครบในรอบที่ ${r.fittings.join(", ")}`;
      case "low-speech":
        return `มี ${r.takes} ครั้งอัดที่จับเสียงพูดได้น้อยกว่า ${c.minSpeechFrames} เฟรม (รอบที่ ${r.fittings.join(", ")}) ให้อัดใหม่`;
      case "separation":
        return `ประโยคเสียงนาสิกกับประโยคไม่มีเสียงนาสิกห่างกันไม่ถึง ${fmtNum(c.minSeparation)} จุด ในรอบที่ ${r.fittings.join(", ")}`;
      case "spread":
        return `ค่า${TYPE_LABEL[r.type]}เปลี่ยนไปเมื่อใส่เครื่องใหม่: SD ${r.sd.toFixed(1)} เกิน ${fmtNum(c.maxSd)}`;
    }
  });
}
