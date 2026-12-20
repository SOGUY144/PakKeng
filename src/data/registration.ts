/**
 * Child registration (brief 4.9 "หน้าลงทะเบียนเด็ก") — the data model and its validation; there is no form yet.
 * A child is known by a code only. Clinical fields are what the therapist enters; nothing is ever inferred.
 */

/** Velopharyngeal closure as assessed (not a diagnosis made by this app). */
export type VpClosureStatus = "complete" | "borderline" | "incomplete" | "unknown";
export type VpAssessmentMethod = "nasoendoscopy" | "videofluoroscopy" | "perceptual" | "unknown";
export type FistulaStatus = "yes" | "no" | "unknown";
/** Parental consent for storing the child's audio. Until "granted", no audio reference is kept for this child. */
export type AudioConsent = "not-asked" | "granted" | "refused" | "withdrawn";

export interface ChildRegistration {
  code: string;
  vp: { closure: VpClosureStatus; method: VpAssessmentMethod; /** YYYY-MM-DD */ assessedOn: string | null };
  fistula: FistulaStatus;
  /** Training goals in the therapist's words (1–5). */
  goals: string[];
  notes: string;
  consent: { audio: AudioConsent; /** YYYY-MM-DD the signed form was received */ recordedAt: string | null };
  registeredAt: string;
  updatedAt: string;
}

export interface RegistrationInput {
  code: string;
  vp: { closure: VpClosureStatus; method: VpAssessmentMethod; assessedOn?: string | null };
  fistula: FistulaStatus;
  goals: string[];
  notes?: string;
  consent?: { audio: AudioConsent; recordedAt?: string | null };
}

export type RegistrationField = "code" | "vp" | "fistula" | "goals" | "notes" | "consent";

export interface RegistrationCheck {
  ok: boolean;
  /** The normalised registration (only when ok). */
  value?: ChildRegistration;
  errors: Partial<Record<RegistrationField, string>>;
  /** Accepted, but worth a second look (privacy, missing method). */
  warnings: string[];
}

export const VP_CLOSURE_LABEL: Record<VpClosureStatus, string> = {
  complete: "ปิดสนิท",
  borderline: "ปิดได้บางครั้ง / ก้ำกึ่ง",
  incomplete: "ปิดไม่สนิท",
  unknown: "ยังไม่ทราบ",
};

export const VP_METHOD_LABEL: Record<VpAssessmentMethod, string> = {
  nasoendoscopy: "ส่องกล้องทางจมูก (nasoendoscopy)",
  videofluoroscopy: "เอกซเรย์ภาพเคลื่อนไหว (videofluoroscopy)",
  perceptual: "ประเมินจากการฟัง (perceptual)",
  unknown: "ยังไม่ทราบ",
};

export const FISTULA_LABEL: Record<FistulaStatus, string> = { yes: "มีรูรั่ว", no: "ไม่มีรูรั่ว", unknown: "ยังไม่ทราบ" };

const CLOSURES: readonly VpClosureStatus[] = ["complete", "borderline", "incomplete", "unknown"];
const METHODS: readonly VpAssessmentMethod[] = ["nasoendoscopy", "videofluoroscopy", "perceptual", "unknown"];
const FISTULAS: readonly FistulaStatus[] = ["yes", "no", "unknown"];
const CONSENTS: readonly AudioConsent[] = ["not-asked", "granted", "refused", "withdrawn"];

export const REGISTRATION_LIMITS = { codeMax: 16, goalsMin: 1, goalsMax: 5, goalMax: 120, notesMax: 500 } as const;

const THAI = /[฀-๿]/;
const THAI_HONORIFIC = /^(ด\.?\s*ช\.?|ด\.?\s*ญ\.?|เด็กชาย|เด็กหญิง|นางสาว|นาย|นาง|น\.\s*ส\.?)/;
const EN_HONORIFIC = /^(mr|mrs|ms|miss|master|mstr|dr)(\.|\s)/i;
const TWO_WORDS = /([฀-๿]{2,}|[A-Za-z]{2,})\s+([฀-๿]{2,}|[A-Za-z]{2,})/;
const THAI_ID = /(^|\D)\d{13}(\D|$)|\d-\d{4}-\d{5}-\d{2}-\d/;
const PHONE = /(^|\D)0\d{8,9}(\D|$)|0\d{1,2}-\d{3}-\d{4}/;

/**
 * Check a child code. Errors block saving; warnings are shown. Anything that reads like a person's name (two words,
 * an honorific, Thai letters, letters without a number), an ID number or a phone number is refused.
 */
export function checkChildCode(raw: string, existingCodes: readonly string[] = []): { error: string | null; warnings: string[] } {
  const code = (raw ?? "").normalize("NFC").trim();
  const warnings: string[] = [];
  const err = (error: string) => ({ error, warnings });
  if (code === "") return err("ใส่รหัสเด็ก เช่น C-014");
  if (THAI_HONORIFIC.test(code) || EN_HONORIFIC.test(code)) return err("ดูเหมือนชื่อ (มีคำนำหน้าชื่อ) ให้ใช้รหัสแทนชื่อ เช่น C-014");
  if (TWO_WORDS.test(code)) return err("ดูเหมือนชื่อ-นามสกุล ให้ใช้รหัสแทนชื่อ เช่น C-014");
  if (/\s/.test(code)) return err("รหัสต้องไม่มีช่องว่าง");
  if (THAI.test(code)) return err("รหัสใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และ - _ . (ตัวอักษรไทยมักเป็นชื่อ)");
  if (THAI_ID.test(code)) return err("ห้ามใช้เลขบัตรประชาชนเป็นรหัส");
  if (PHONE.test(code)) return err("ห้ามใช้เบอร์โทรเป็นรหัส");
  if (!/^[A-Za-z0-9._-]+$/.test(code)) return err("รหัสใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และ - _ .");
  if (code.length > REGISTRATION_LIMITS.codeMax) return err(`รหัสยาวได้ไม่เกิน ${REGISTRATION_LIMITS.codeMax} ตัว`);
  if (!/\d/.test(code)) return err("รหัสต้องมีตัวเลขอย่างน้อยหนึ่งตัว (เช่น C-014) ตัวอักษรล้วนมักเป็นชื่อ");
  if (existingCodes.some((c) => c.toLowerCase() === code.toLowerCase())) return err("มีรหัสนี้แล้ว");
  if (/^\d{6,}$/.test(code)) warnings.push("รหัสเป็นตัวเลขล้วนยาว อาจเป็นเลข HN ของโรงพยาบาล ควรใช้รหัสของโครงการแทน");
  if (/[A-Za-z]{4,}/.test(code)) warnings.push("รหัสมีตัวอักษรติดกันหลายตัว ตรวจให้แน่ใจว่าไม่ใช่ชื่อเด็ก");
  return { error: null, warnings };
}

/** A real calendar date "YYYY-MM-DD" that is not after `now`. */
function dateError(v: string | null | undefined, now: Date, what: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return `${what}ต้องอยู่ในรูป ปปปป-ดด-วว`;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return `${what}ไม่มีอยู่จริง`;
  if (d.getTime() > now.getTime()) return `${what}ต้องไม่อยู่ในอนาคต`;
  return null;
}

/**
 * Validate and normalise a registration. `existingCodes` = codes of the other children (for uniqueness);
 * `current` = the registration being edited (keeps registeredAt).
 */
export function validateRegistration(input: RegistrationInput, opts: { now: Date; existingCodes?: readonly string[]; current?: ChildRegistration }): RegistrationCheck {
  const errors: Partial<Record<RegistrationField, string>> = {};
  const warnings: string[] = [];
  const i = (input ?? {}) as Partial<RegistrationInput>;

  const code = checkChildCode(String(i.code ?? ""), opts.existingCodes);
  if (code.error) errors.code = code.error;
  warnings.push(...code.warnings);

  const vp = (i.vp ?? {}) as Partial<RegistrationInput["vp"]>;
  if (!CLOSURES.includes(vp.closure as VpClosureStatus) || !METHODS.includes(vp.method as VpAssessmentMethod)) {
    errors.vp = "เลือกผลการปิดของเพดานอ่อนและวิธีประเมินจากรายการ";
  } else if (vp.closure === "unknown" && vp.method !== "unknown") {
    errors.vp = "เลือกวิธีประเมินแล้วแต่ยังไม่ได้เลือกผล ให้เลือกผล หรือเลือกวิธีประเมินเป็น “ยังไม่ทราบ”";
  } else {
    const de = dateError(vp.assessedOn, opts.now, "วันที่ประเมิน");
    if (de) errors.vp = de;
    else if (vp.closure !== "unknown" && vp.method === "unknown") warnings.push("ระบุวิธีประเมินการปิดของเพดานอ่อนด้วย (ผลจากต่างวิธีกันเทียบกันตรง ๆ ไม่ได้)");
  }

  if (!FISTULAS.includes(i.fistula as FistulaStatus)) errors.fistula = "เลือกว่ามีรูรั่วที่เพดานหรือไม่ (มี / ไม่มี / ยังไม่ทราบ)";

  const goals = [...new Set((Array.isArray(i.goals) ? i.goals : []).map((g) => String(g ?? "").trim()).filter((g) => g !== ""))];
  if (goals.length < REGISTRATION_LIMITS.goalsMin) errors.goals = "ใส่เป้าหมายการฝึกอย่างน้อย 1 ข้อ";
  else if (goals.length > REGISTRATION_LIMITS.goalsMax) errors.goals = `ใส่เป้าหมายได้ไม่เกิน ${REGISTRATION_LIMITS.goalsMax} ข้อ`;
  else if (goals.some((g) => g.length > REGISTRATION_LIMITS.goalMax)) errors.goals = `เป้าหมายแต่ละข้อยาวได้ไม่เกิน ${REGISTRATION_LIMITS.goalMax} ตัวอักษร`;

  const notes = String(i.notes ?? "").trim();
  if (notes.length > REGISTRATION_LIMITS.notesMax) errors.notes = `บันทึกยาวได้ไม่เกิน ${REGISTRATION_LIMITS.notesMax} ตัวอักษร`;
  const identifying = (t: string) => PHONE.test(t) || THAI_ID.test(t) || /(ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|นางสาว|นาย|นาง)\S/.test(t) || /\b(mr|mrs|ms|miss)\.?\s+[A-Za-z]/i.test(t);
  if (identifying(notes) || goals.some(identifying)) warnings.push("ข้อความนี้อาจมีข้อมูลระบุตัวตน (ชื่อ เบอร์โทร เลขบัตร) ควรลบออก");

  const consentIn = i.consent ?? { audio: "not-asked" as const, recordedAt: null };
  if (!CONSENTS.includes(consentIn.audio)) errors.consent = "สถานะใบยินยอมไม่อยู่ในรายการ";
  else if (consentIn.audio === "granted" && !consentIn.recordedAt) errors.consent = "ระบุวันที่ได้รับใบยินยอมที่ผู้ปกครองลงนามแล้ว";
  else {
    const de = dateError(consentIn.recordedAt, opts.now, "วันที่ได้รับใบยินยอม");
    if (de) errors.consent = de;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors, warnings };
  const at = opts.now.toISOString();
  return {
    ok: true,
    errors,
    warnings,
    value: {
      code: String(i.code).normalize("NFC").trim(),
      vp: { closure: vp.closure as VpClosureStatus, method: vp.method as VpAssessmentMethod, assessedOn: vp.assessedOn || null },
      fistula: i.fistula as FistulaStatus,
      goals,
      notes,
      consent: { audio: consentIn.audio, recordedAt: consentIn.recordedAt || null },
      registeredAt: opts.current?.registeredAt ?? at,
      updatedAt: at,
    },
  };
}

/** Audio of this child may be kept only with recorded parental consent (brief §2: no child audio before consent). */
export function audioAllowed(r: ChildRegistration | undefined): boolean {
  return r?.consent.audio === "granted" && !!r.consent.recordedAt;
}
