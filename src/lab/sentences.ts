/**
 * ประโยคสำหรับเครื่องมือทดสอบความแม่น (ผู้ใหญ่ในทีมอ่านออกเสียง)
 * - oral: ไม่มีเสียงนาสิกเลย ผ่านตัวตรวจ thaiNasal.oralIssues ทุกประโยค (มีเทสต์)
 * - nasal: มีเสียงนาสิกเยอะ (ตัวอักษรนาสิกอย่างน้อยครึ่งหนึ่งของพยัญชนะ มีเทสต์)
 * ชุดตั้งต้นที่ทีมซอฟต์แวร์เขียนเอง ยังไม่ได้ตรวจกับนักแก้ไขการพูด และไม่ใช่ชุดมาตรฐานของ Nasometer
 * ทุกรอบใส่เครื่องใช้ประโยคชุดเดียวกัน (k ประโยคแรกของแต่ละแบบ) เพื่อให้เทียบรอบกันได้
 */

export type SentenceType = "oral" | "nasal";

export interface LabSentence {
  id: string;
  type: SentenceType;
  text: string;
}

/** A nasal sentence must have at least this share of nasal letters… */
export const NASAL_HEAVY_MIN_SHARE = 0.5;
/** …and at least this many nasal letters. */
export const NASAL_HEAVY_MIN_UNITS = 6;

export const LAB_SENTENCES: readonly LabSentence[] = [
  { id: "o1", type: "oral", text: "ปู่ไปตกปลา" },
  { id: "o2", type: "oral", text: "พ่อซื้อไข่ไก่" },
  { id: "o3", type: "oral", text: "ป้าซื้อเสื้อสีฟ้า" },
  { id: "o4", type: "oral", text: "พี่สาวซักเสื้อ" },
  { id: "o5", type: "oral", text: "ป้าทอดไข่เจียว" },
  { id: "o6", type: "oral", text: "เด็ก ๆ ไปเที่ยวทะเล" },
  { id: "o7", type: "oral", text: "ปู่ปลูกผักชี" },
  { id: "o8", type: "oral", text: "เด็กเก็บเปลือกหอย" },
  { id: "n1", type: "nasal", text: "แม่มองเห็นแมงมุม" },
  { id: "n2", type: "nasal", text: "หนูนำมะม่วงมาให้แม่" },
  { id: "n3", type: "nasal", text: "น้องนั่งมองนกน้อย" },
  { id: "n4", type: "nasal", text: "ลุงนั่งมองม้า" },
  { id: "n5", type: "nasal", text: "แมวน้อยนอนนิ่ง ๆ" },
  { id: "n6", type: "nasal", text: "หมีน้อยกินน้ำมะนาว" },
  { id: "n7", type: "nasal", text: "ม้าน้อยเดินเล่นในนา" },
  { id: "n8", type: "nasal", text: "น้องนำนมมาให้แม่" },
];

/** The first `k` sentences of one type (the same ones in every fitting). */
export function sentencesFor(type: SentenceType, k: number): LabSentence[] {
  return LAB_SENTENCES.filter((s) => s.type === type).slice(0, Math.max(0, k));
}

export function sentenceById(id: string): LabSentence | null {
  return LAB_SENTENCES.find((s) => s.id === id) ?? null;
}

/** How many sentences of each type exist (upper bound for "sentences per type"). */
export const MAX_PER_TYPE = Math.min(LAB_SENTENCES.filter((s) => s.type === "oral").length, LAB_SENTENCES.filter((s) => s.type === "nasal").length);
