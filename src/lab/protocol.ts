import { MAX_PER_TYPE, sentencesFor, type SentenceType } from "./sentences";
import type { Criteria, LabConfig, LabSession, LabTake } from "./types";

/**
 * ลำดับการทดสอบ (ข้อ 4.10): ใส่เครื่อง N รอบ (ถอดออกแล้วใส่ใหม่ระหว่างรอบ) · ในแต่ละรอบอ่านประโยคไม่มีเสียงนาสิก
 * สลับกับประโยคเสียงนาสิกเยอะ อย่างละ k ประโยค · ทุกรอบใช้ประโยคชุดเดียวกัน
 * ทุกฟังก์ชันในไฟล์นี้เป็น pure: รับ session คืน session ใหม่
 */

/** Prototype defaults (ค่าตั้งต้นของต้นแบบ ต้องทบทวนกับทีม). */
export const DEFAULT_CRITERIA: Criteria = { minSeparation: 20, maxSd: 5, minSpeechFrames: 20 };
export const DEFAULT_CONFIG: LabConfig = { fittings: 3, perType: 3, criteria: DEFAULT_CRITERIA };
export const FITTINGS_MIN = 2;
export const FITTINGS_MAX = 10;

export interface PlannedStep {
  step: number;
  sentenceId: string;
  type: SentenceType;
}

/** The 2k steps of one fitting: oral 1, nasal 1, oral 2, nasal 2, … */
export function planSteps(perType: number): PlannedStep[] {
  const oral = sentencesFor("oral", perType);
  const nasal = sentencesFor("nasal", perType);
  const out: PlannedStep[] = [];
  for (let i = 0; i < Math.min(oral.length, nasal.length); i++) {
    out.push({ step: out.length + 1, sentenceId: oral[i].id, type: "oral" });
    out.push({ step: out.length + 1, sentenceId: nasal[i].id, type: "nasal" });
  }
  return out;
}

function int(v: number, lo: number, hi: number, fallback: number): number {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;
}

function nonNeg(v: number, fallback: number): number {
  return Number.isFinite(v) ? Math.max(0, v) : fallback;
}

export function clampCriteria(c: Criteria): Criteria {
  return {
    minSeparation: nonNeg(c.minSeparation, DEFAULT_CRITERIA.minSeparation),
    maxSd: nonNeg(c.maxSd, DEFAULT_CRITERIA.maxSd),
    minSpeechFrames: int(c.minSpeechFrames, 1, 100_000, DEFAULT_CRITERIA.minSpeechFrames),
  };
}

export function clampConfig(c: LabConfig): LabConfig {
  return {
    fittings: int(c.fittings, FITTINGS_MIN, FITTINGS_MAX, DEFAULT_CONFIG.fittings),
    perType: int(c.perType, 1, MAX_PER_TYPE, DEFAULT_CONFIG.perType),
    criteria: clampCriteria(c.criteria),
  };
}

const TESTER_CODE = /^[A-Z0-9_-]{1,12}$/;

export function normalizeTesterCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Why a tester code cannot be used (Thai text is refused: it is most likely a name), or null when it is fine. */
export function testerCodeError(raw: string): string | null {
  const code = normalizeTesterCode(raw);
  if (code === "") return "ใส่รหัสผู้ทดสอบก่อน เช่น T01";
  if (/[฀-๿]/.test(code)) return "ใช้ตัวอักษรอังกฤษหรือตัวเลขเป็นรหัส ห้ามใส่ชื่อ";
  if (!TESTER_CODE.test(code)) return "รหัสใช้ได้แค่ A–Z 0–9 - _ ยาวไม่เกิน 12 ตัว ไม่มีช่องว่าง";
  return null;
}

export function createSession(testerCode: string, config: LabConfig, now: Date, id: string): LabSession {
  return {
    version: 1,
    id,
    createdAt: now.toISOString(),
    testerCode: normalizeTesterCode(testerCode),
    config: clampConfig(config),
    takes: [],
    cursor: { fitting: 1, step: 1 },
    fitted: 0,
  };
}

export function stepsPerFitting(s: LabSession): number {
  return planSteps(s.config.perType).length;
}

function inPlan(s: LabSession, fitting: number, step: number): boolean {
  return Number.isInteger(fitting) && Number.isInteger(step) && fitting >= 1 && fitting <= s.config.fittings && step >= 1 && step <= stepsPerFitting(s);
}

/** Next step; after the last step of the last fitting the cursor becomes null (summary). */
export function advance(s: LabSession): LabSession {
  if (!s.cursor) return s;
  const { fitting, step } = s.cursor;
  if (step < stepsPerFitting(s)) return { ...s, cursor: { fitting, step: step + 1 } };
  if (fitting < s.config.fittings) return { ...s, cursor: { fitting: fitting + 1, step: 1 } };
  return { ...s, cursor: null };
}

/** Jump to a step (to redo it). Steps outside the plan are ignored. */
export function goTo(s: LabSession, fitting: number, step: number): LabSession {
  return inPlan(s, fitting, step) ? { ...s, cursor: { fitting, step } } : s;
}

/** The tester confirmed the device is on (again) for this fitting. */
export function confirmFitted(s: LabSession, fitting: number): LabSession {
  return { ...s, fitted: Math.max(s.fitted, Math.min(fitting, s.config.fittings)) };
}

/** A recorded take before the session gives it its sentence and attempt number. */
export type NewTake = Omit<LabTake, "sentenceId" | "sentenceType" | "attempt" | "superseded">;

/** Store a take; an earlier take of the same step stays (for the CSV) but is marked superseded. */
export function addTake(s: LabSession, take: NewTake): LabSession {
  if (!inPlan(s, take.fitting, take.step)) return s;
  const planned = planSteps(s.config.perType)[take.step - 1];
  const same = (t: LabTake) => t.fitting === take.fitting && t.step === take.step;
  const attempt = s.takes.filter(same).length + 1;
  const takes = s.takes.map((t) => (same(t) && !t.superseded ? { ...t, superseded: true } : t));
  takes.push({ ...take, sentenceId: planned.sentenceId, sentenceType: planned.type, attempt, superseded: false });
  return { ...s, takes };
}

/** The take of a step that counts (the latest attempt), or null when the step has not been recorded. */
export function activeTake(s: LabSession, fitting: number, step: number): LabTake | null {
  return s.takes.find((t) => t.fitting === fitting && t.step === step && !t.superseded) ?? null;
}
