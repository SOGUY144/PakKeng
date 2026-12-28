import { MAX_PER_TYPE, sentenceById, sentencesFor, type SentenceType } from "./sentences";
import type { Criteria, LabConfig, LabSession, LabTake, LabTarget } from "./types";

/**
 * ลำดับการทดสอบ (ภาพ F): ใส่เครื่อง 5 ครั้ง (ถอดออกแล้วใส่ใหม่ทุกครั้ง) · แต่ละครั้งอ่านประโยคไม่มีเสียงนาสิก 3 รอบ
 * แล้วประโยคเสียงนาสิกเยอะ 3 รอบ · ทุกครั้งใช้ประโยคคู่เดิม
 * ชุดที่บันทึกจากรุ่นแรก (3 ครั้ง สลับประโยค) ยังเปิดได้ตามลำดับเดิม: ดู LabConfig.plan
 * ทุกฟังก์ชันในไฟล์นี้เป็น pure: รับ session คืน session ใหม่
 */

/** Empty on purpose: a clinician sets the numbers. */
export const NO_CRITERIA: Criteria = { minSeparation: null, maxRange: null, maxSd: null, minSpeechFrames: null };
export const DEFAULT_SENTENCES: Record<SentenceType, string> = { oral: "o1", nasal: "n1" };
export const DEFAULT_CONFIG: LabConfig = { fittings: 5, perType: 3, plan: "blocks", sentences: DEFAULT_SENTENCES, criteria: NO_CRITERIA };
export const FITTINGS_MIN = 2;
export const FITTINGS_MAX = 10;

export interface PlannedStep {
  step: number;
  sentenceId: string;
  type: SentenceType;
}

/** The steps of one fitting, in the order this run records them. */
export function planSteps({ perType, plan, sentences = DEFAULT_SENTENCES }: Pick<LabConfig, "perType" | "plan" | "sentences">): PlannedStep[] {
  if (plan === "blocks") {
    return (["oral", "nasal"] as const).flatMap((type, b) => Array.from({ length: perType }, (_, i) => ({ step: b * perType + i + 1, sentenceId: sentences[type], type })));
  }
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

/** Only a real number is a criterion: null, "", a missing field or NaN all mean "not set", never 0. */
function limit(v: unknown, clamp: (n: number) => number): number | null {
  return typeof v === "number" && Number.isFinite(v) ? clamp(v) : null;
}

export function clampCriteria(c: Criteria): Criteria {
  return {
    minSeparation: limit(c.minSeparation, (n) => Math.max(0, n)),
    maxRange: limit(c.maxRange, (n) => Math.max(0, n)),
    maxSd: limit(c.maxSd, (n) => Math.max(0, n)),
    minSpeechFrames: limit(c.minSpeechFrames, (n) => Math.min(100_000, Math.max(1, Math.round(n)))),
  };
}

const sentenceOf = (type: SentenceType, id: unknown): string => (typeof id === "string" && sentenceById(id)?.type === type ? id : DEFAULT_SENTENCES[type]);

export function clampConfig(c: LabConfig): LabConfig {
  return {
    ...(c.plan === "blocks" ? { plan: c.plan, sentences: { oral: sentenceOf("oral", c.sentences?.oral), nasal: sentenceOf("nasal", c.sentences?.nasal) } } : {}),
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

/** Same rule for the baffle version, which may be left empty (then the result cannot be tied to a device). */
export function baffleError(raw: string): string | null {
  const v = normalizeTesterCode(raw);
  return v === "" || TESTER_CODE.test(v) ? null : "ใช้ A–Z 0–9 - _ ยาวไม่เกิน 12 ตัว เช่น B";
}

export function createSession(testerCode: string, config: LabConfig, now: Date, id: string, baffle = ""): LabSession {
  return {
    version: 1,
    id,
    createdAt: now.toISOString(),
    testerCode: normalizeTesterCode(testerCode),
    config: clampConfig(config),
    takes: [],
    cursor: { fitting: 1, step: 1 },
    fitted: 0,
    baffle: normalizeTesterCode(baffle) || null,
    target: null,
    refit: null,
  };
}

export function stepsPerFitting(s: LabSession): number {
  return planSteps(s.config).length;
}

function inPlan(s: LabSession, fitting: number, step: number): boolean {
  return Number.isInteger(fitting) && Number.isInteger(step) && fitting >= 1 && fitting <= s.config.fittings && step >= 1 && step <= stepsPerFitting(s);
}

/** Jump to a step (to redo it). Steps outside the plan are ignored. */
export function goTo(s: LabSession, fitting: number, step: number): LabSession {
  return inPlan(s, fitting, step) ? { ...s, cursor: { fitting, step } } : s;
}

/** The tester confirmed the device is on (again) for this fitting. */
export function confirmFitted(s: LabSession, fitting: number): LabSession {
  return { ...s, refit: s.refit === fitting ? null : s.refit, fitted: Math.max(s.fitted, Math.min(fitting, s.config.fittings)) };
}

/** The device must be put on (again) before the step on screen can be recorded. */
export function needsFitting(s: LabSession): boolean {
  return s.cursor !== null && (s.cursor.fitting > s.fitted || s.refit === s.cursor.fitting);
}

/** Do one fitting again. Its takes stay for the CSV; the summary waits for the new ones. */
export function redoFitting(s: LabSession, fitting: number): LabSession {
  if (!inPlan(s, fitting, 1)) return s;
  return { ...s, takes: s.takes.map((t) => (t.fitting === fitting ? { ...t, superseded: true } : t)), cursor: { fitting, step: 1 }, refit: fitting };
}

export type TargetChange = "source" | "device" | "fw";

/** What differs from the device this run started with; null = same, or nothing recorded yet. */
export function targetChange(s: LabSession, now: LabTarget): TargetChange | null {
  if (!s.target) return null;
  if (s.target.source !== now.source) return "source";
  if (s.target.deviceId !== now.deviceId) return "device";
  return s.target.fw !== now.fw ? "fw" : null;
}

/** A recorded take before the session gives it its sentence and attempt number. */
export type NewTake = Omit<LabTake, "sentenceId" | "sentenceType" | "attempt" | "superseded">;

/** Store a take; an earlier take of the same step stays (for the CSV) but is marked superseded. */
export function addTake(s: LabSession, take: NewTake): LabSession {
  if (!inPlan(s, take.fitting, take.step)) return s;
  const now: LabTarget = { source: take.source, deviceId: take.deviceId, fw: take.fw };
  if (s.config.plan === "blocks") {
    // one run = one device: a take from another one, or one whose device changed halfway, is refused
    if (targetChange(s, now)) return s;
    if (take.rows.some((r) => (r.deviceId ?? take.deviceId) !== take.deviceId || (r.fw ?? take.fw) !== take.fw)) return s;
  }
  const planned = planSteps(s.config)[take.step - 1];
  const same = (t: LabTake) => t.fitting === take.fitting && t.step === take.step;
  const attempt = s.takes.filter(same).length + 1;
  const takes = s.takes.map((t) => (same(t) && !t.superseded ? { ...t, superseded: true } : t));
  takes.push({ ...take, sentenceId: planned.sentenceId, sentenceType: planned.type, attempt, superseded: false });
  return { ...s, takes, target: s.config.plan === "blocks" ? (s.target ?? now) : s.target };
}

/** The take of a step that counts (the latest attempt), or null when the step has not been recorded. */
export function activeTake(s: LabSession, fitting: number, step: number): LabTake | null {
  return s.takes.find((t) => t.fitting === fitting && t.step === step && !t.superseded) ?? null;
}
