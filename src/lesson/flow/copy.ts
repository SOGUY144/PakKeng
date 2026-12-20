/**
 * Words the lesson flow hands to the UI (#5 character / lesson screen). Data only, no UI here.
 * Rules (brief 4.3, 4.5): gentle, never "ผิด"; the parent buttons never say ถูก/ผิด.
 * Prototype wording — Palm and the therapist may change any of it (copy.test.ts keeps the rules).
 */
import { clusterFreeForm, normalizeThai } from "./targets";
import type { HintReason, ParentRating } from "./types";

export const PARENT_RATING_LABEL: Record<ParentRating, string> = {
  like: "เหมือนตัวอย่าง",
  notLike: "ไม่เหมือนตัวอย่าง",
};

/** For a parent who did not hear the attempt: the attempt is recorded as values-only. */
export const PARENT_NO_RATING_LABEL = "ไม่ได้ฟัง ข้ามไป";

/** One short line per hint, spoken/shown with the picture of the part that needs work. */
export const HINT_COPY: Record<HintReason, string> = {
  tooQuiet: "พูดดังขึ้นอีกนิดนะ",
  tooLoud: "พูดเบาลงหน่อยก็ได้นะ",
  noSignal: "ลองพูดอีกครั้งนะ",
  parentNotLike: "ฟังเพื่อนพูดอีกรอบ แล้วลองพูดให้เหมือนกันนะ",
  nasalAirLeak: "ลมออกทางจมูกนิดหนึ่ง ลองให้ลมออกทางปากนะ",
  nasalResonanceHigh: "เสียงไปทางจมูกนิดหนึ่ง ลองให้เสียงออกทางปากนะ",
  nasalResonanceLow: "คำนี้มีเสียงออกจมูกด้วย ลองฟังเพื่อนอีกรอบนะ",
};

export const CELEBRATE_COPY = "เก่งมาก!";
/** Values fine but no parent answer: thanks for trying, no celebration (it is not a pass). */
export const VALUES_ONLY_COPY = "พูดแล้ว ไปคำต่อไปกัน";
export const STEP_BACK_COPY = "ลองคำนี้ก่อนนะ แล้วค่อยกลับมาใหม่";
/** Shown to the adult whenever the example voice is synthetic (brief 4.5). */
export const AI_VOICE_WARNING = "เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน";

/**
 * Note next to the parent buttons for a word with a droppable ล/ร cluster, so that ปา for ปลา is rated as like the
 * example. null when the word has no such cluster (or the word bank accepts no other form).
 */
export function clusterNote(word: string, explicitForms?: readonly string[]): string | null {
  const w = normalizeThai(word);
  const free = explicitForms ? explicitForms.map(normalizeThai).find((f) => f.length > 0 && f !== w) : clusterFreeForm(w);
  if (!free || free === w) return null;
  return `ถ้าน้องพูด “${free}” แทน “${w}” ก็นับว่าเหมือนตัวอย่าง`;
}
