/**
 * ตัวตรวจประโยค "ไม่มีเสียงนาสิกเลย" สำหรับเครื่องมือทดสอบความแม่น (ข้อ 4.10)
 *
 * กฎ (ตาม brief ข้อ 4.6): ห้ามมี ม น ง ญ ณ ที่ไหนในประโยค · ห้ามมีตัวสะกดที่ออกเสียงนาสิก
 * (แม่กม: ม · แม่กน: น ญ ณ ร ล ฬ · แม่กง: ง) · ห้ามมีสระ อำ
 *
 * ตัวตรวจเลือกทาง "ปลอดภัยไว้ก่อน": ร ล ฬ จะผ่านก็ต่อเมื่อแน่ใจว่าเป็นพยัญชนะต้น (ตามด้วยสระ/วรรณยุกต์
 * หรืออยู่หลังสระหน้า เ แ โ ใ ไ ทันที) คำที่เป็นเสียงปากจริงบางคำจึงถูกปัด เช่น "ใคร" "รถ" — ไม่เป็นไร
 * เพราะสิ่งที่ห้ามพลาดคือการปล่อยเสียงนาสิกหลุดเข้าไปในชุดประโยคปาก
 * ตัวเลข อักษรละติน ไม้ทัณฑฆาต (์) และ ฯ ถูกปัดทั้งหมด เพราะทำให้ไม่รู้ว่าคนอ่านออกเสียงอย่างไร
 */

export type OralIssueKind = "nasal-consonant" | "am-vowel" | "nasal-final" | "unsupported";

export interface OralIssue {
  /** Index of the offending character in the string (UTF-16 code unit = one Thai character). */
  index: number;
  char: string;
  kind: OralIssueKind;
}

const NASAL_CONSONANTS = new Set(["ม", "น", "ง", "ญ", "ณ"]);
/** Sara am, and nikhahit (the dot of อำ when it is typed as ํ + า). */
const AM = new Set(["ำ", "ํ"]);
/** Liquids that read /n/ when they close a syllable. */
const LIQUIDS = new Set(["ร", "ล", "ฬ"]);
/** Vowels written before the consonant they belong to: the next consonant is always an initial. */
const LEADING_VOWELS = new Set(["เ", "แ", "โ", "ใ", "ไ"]);
/** Marks that only ever sit on (or follow) an initial consonant. */
const AFTER_INITIAL = new Set(["ะ", "ั", "า", "ำ", "ิ", "ี", "ึ", "ื", "ุ", "ู", "ๅ", "็", "่", "้", "๊", "๋"]);
/** Other Thai vowels and tone marks that are fine in an oral sentence. */
const OK_MARKS = new Set([...AFTER_INITIAL, ...LEADING_VOWELS, "ๆ"]);
const PUNCTUATION = /[\s.,!?"'()\-–—…:;]/;

const isThaiConsonant = (c: string) => c >= "ก" && c <= "ฮ";

function liquidIsInitial(text: string, i: number): boolean {
  const prev = text[i - 1];
  const next = text[i + 1];
  if (prev !== undefined && LEADING_VOWELS.has(prev)) return true;
  return next !== undefined && AFTER_INITIAL.has(next);
}

/** Every reason the text is not a purely oral sentence (empty = oral only). */
export function oralIssues(text: string): OralIssue[] {
  const out: OralIssue[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (NASAL_CONSONANTS.has(c)) out.push({ index: i, char: c, kind: "nasal-consonant" });
    else if (AM.has(c)) out.push({ index: i, char: c, kind: "am-vowel" });
    else if (LIQUIDS.has(c)) {
      if (!liquidIsInitial(text, i)) out.push({ index: i, char: c, kind: "nasal-final" });
    } else if (isThaiConsonant(c) || OK_MARKS.has(c) || PUNCTUATION.test(c)) {
      // fine
    } else out.push({ index: i, char: c, kind: "unsupported" });
  }
  return out;
}

export function isOralOnly(text: string): boolean {
  return oralIssues(text).length === 0;
}

export interface NasalStats {
  /** Nasal units: ม น ง ญ ณ, อำ, and ร ล ฬ closing a syllable. */
  nasal: number;
  /** All consonant letters plus อำ. */
  units: number;
  /** nasal ÷ units (0 for empty text). */
  share: number;
}

/** How nasal-heavy a sentence is, by letters (a rough check for the nasal sentence set, not a phonetic analysis). */
export function nasalStats(text: string): NasalStats {
  let nasal = 0;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (AM.has(c)) {
      units++;
      nasal++;
    } else if (isThaiConsonant(c)) {
      units++;
      if (NASAL_CONSONANTS.has(c) || (LIQUIDS.has(c) && !liquidIsInitial(text, i))) nasal++;
    }
  }
  return { nasal, units, share: units === 0 ? 0 : nasal / units };
}
