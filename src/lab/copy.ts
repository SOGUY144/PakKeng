import type { FailReason, LabSummary, RowResult, TakeProblem } from "./summary";
import { targetChange, type TargetChange } from "./protocol";
import type { Criteria, LabSession, LabTarget } from "./types";

/** Required wording (brief rule): shown on the lab page, word for word. */
export const LAB_DISCLAIMER = "ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา";
/** On the page in every state. Only a clinician's confirmation could remove it, and the app has no such step yet. */
export const NOT_PASSED_TITLE = "ยังไม่ผ่าน · ห้ามใช้กับเด็ก";
export const CRITERIA_NOTE = "ให้หมอหรือนักแก้ไขการพูดกำหนด เว้นว่างไว้ได้";

export const TYPE_LABEL = { oral: "ประโยคไม่มีเสียงนาสิก", nasal: "ประโยคเสียงนาสิกเยอะ" } as const;

/** 20 → "20", 7.25 → "7.3" */
export function fmtNum(v: number, digits = 1): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(digits);
}

export type Outcome = "incomplete" | "demo" | "no-criteria" | "not-met" | "unknown-device" | "other-device" | "met";

export interface LabStatus {
  title: typeof NOT_PASSED_TITLE;
  outcome: Outcome;
  detail: string;
}

/** The status box. The title never changes; the detail says where this run stands. `now` = what is connected at the moment. */
export function labStatus(session: LabSession | null, s: LabSummary | null, now: LabTarget | null = null): LabStatus {
  const of = (outcome: Outcome, detail: string): LabStatus => ({ title: NOT_PASSED_TITLE, outcome, detail });
  if (!session || !s) return of("incomplete", "ยังไม่มีผลทดสอบของเครื่องนี้");
  if (s.source === "demo" || s.source === "mixed") return of("demo", "ชุดนี้มีค่าจากโหมดสาธิต ใช้ลองขั้นตอนเท่านั้น ไม่นับเป็นผลของเครื่อง");
  if (!s.complete) return of("incomplete", `ยังทดสอบไม่ครบ ${session.config.fittings} ครั้ง`);
  if (now?.source === "device" && now.deviceId !== null && targetChange(session, now)) {
    return of("other-device", "ผลชุดนี้เป็นของเครื่องหรือเฟิร์มแวร์อื่น ไม่ใช่ตัวที่ต่ออยู่ ต้องทดสอบใหม่ทั้งชุด");
  }
  const results = [s.separationResult, s.repeatResult];
  const failed = results.filter((r) => r === "no").length;
  if (failed) {
    const again = s.fittings.filter((f) => f.flagged).map((f) => f.fitting);
    return of("not-met", `ครบ ${session.config.fittings} ครั้งแล้ว แต่ผลยังไม่เข้าเกณฑ์ ${failed} ข้อ · ทำครั้งที่ ${again.join(", ")} ใหม่ หรือเริ่มทั้งชุดใหม่`);
  }
  if (results.includes("unset")) return of("no-criteria", `ครบ ${session.config.fittings} ครั้งแล้ว แต่ยังไม่มีเกณฑ์ ให้หมอหรือนักแก้ไขการพูดตั้งก่อน`);
  const t = session.target;
  if (!t?.deviceId || !t.fw || !session.baffle) return of("unknown-device", "ไม่รู้รหัสเครื่อง เฟิร์มแวร์ หรือรุ่นแผ่นกั้น จึงใช้เป็นผลของเครื่องไหนไม่ได้");
  return of("met", "เข้าเกณฑ์รอบนี้แล้ว รอหมอยืนยัน");
}

export function rowResultText(r: RowResult, fittings: number): string {
  return r === "wait" ? `รอครบ ${fittings}` : r === "unset" ? "ยังไม่ตั้งเกณฑ์" : r === "no" ? "ยังไม่ผ่าน" : "เข้าเกณฑ์";
}

/** Always about the signal, never about the reader. */
export const PROBLEM_TEXT: Record<TakeProblem, string> = {
  "mic-missing": "ไมค์ช่องหนึ่งไม่มีสัญญาณ ตรวจสายไมค์ แล้วกดเริ่มอีกครั้ง",
  clipped: "สัญญาณล้น ขยับไมค์ออกหรือลดความไวไมค์ แล้วกดเริ่มอีกครั้ง",
  "low-speech": "เครื่องจับเสียงพูดได้ไม่พอ กดเริ่มอีกครั้ง",
  quiet: "สัญญาณเบาเกินไป ตรวจตำแหน่งไมค์ แล้วกดเริ่มอีกครั้ง",
};

export const CHANGE_TEXT: Record<TargetChange, string> = {
  source: "แหล่งสัญญาณไม่ตรงกับตอนเริ่มชุดนี้ (โหมดสาธิตกับเครื่องจริงปนกันไม่ได้)",
  device: "เครื่องที่ต่ออยู่ไม่ใช่เครื่องของชุดนี้",
  fw: "เฟิร์มแวร์ไม่ตรงกับตอนเริ่มชุดนี้",
};

export function reasonLines(reasons: FailReason[], c: Criteria): string[] {
  return reasons.map((r) => {
    switch (r.code) {
      case "missing-takes":
        return `ยังอัดไม่ครบในครั้งที่ ${r.fittings.join(", ")}`;
      case "unusable":
        return `มี ${r.takes} รอบที่สัญญาณใช้ไม่ได้ (ครั้งที่ ${r.fittings.join(", ")}) ให้อัดใหม่`;
      case "separation":
        return `สองชนิดประโยคห่างกันไม่ถึง ${fmtNum(c.minSeparation ?? 0)} จุด ในครั้งที่ ${r.fittings.join(", ")}`;
      case "spread":
        return r.measure === "range"
          ? `ค่า${TYPE_LABEL[r.type]}ต่างกัน ${r.value.toFixed(1)} จุดเมื่อใส่ใหม่ เกิน ${fmtNum(c.maxRange ?? 0)}`
          : `ค่า${TYPE_LABEL[r.type]}เปลี่ยนไปเมื่อใส่เครื่องใหม่: SD ${r.value.toFixed(1)} เกิน ${fmtNum(c.maxSd ?? 0)}`;
    }
  });
}
