/**
 * Thai syllable labeller (brief 4.6): labels the WHOLE syllable — initial consonant(s), vowel and final sound — so
 * nasal sounds are found wherever they are (บ้าน, ตาม: final; น้ำ, คำ: vowel อำ; หมา: ห นำ + ม).
 *
 * Scope, on purpose: it reads ONE syllable written as it is pronounced (คำอ่าน). Words are stored with explicit
 * syllable splits ("ตะ-หลาด"); there is no general Thai word segmentation here. A spelling it cannot read with
 * certainty throws ThaiSyllableError instead of guessing. Tone is ignored.
 *
 * Phonology follows Standard Thai (e.g. Tingsabadh & Abramson 1993, "Thai", JIPA 23(1):24–28) with one deliberate,
 * conservative exception: initial ญ is /j/ in Standard Thai but /ɲ/ (nasal) in Isan and Northern Thai, so it is
 * flagged `dialectNasal` and counted as nasal for practice selection. Prototype rules — a speech therapist must
 * review the labels (docs/WORDS.md).
 */

export type Phoneme =
  | "p" | "pʰ" | "b" | "t" | "tʰ" | "d" | "k" | "kʰ" | "ʔ"
  | "tɕ" | "tɕʰ" | "f" | "s" | "h"
  | "m" | "n" | "ŋ" | "l" | "r" | "w" | "j";

export type Manner = "plosive" | "affricate" | "fricative" | "nasal" | "approximant" | "glottal";

/**
 * high = oral pressure consonant (plosive, affricate or oral fricative, voiced or voiceless, aspirated or not);
 * low = ย ว ล ร ห ฮ (no oral pressure build-up); nasal = ม น ง ณ; glottal = อ (glottal stop — the typical
 * compensatory substitution in cleft speech, never a pressure target). See docs/WORDS.md for the references.
 */
export type PressureClass = "high" | "low" | "nasal" | "glottal";

/** Final sound class by the Thai rules: ม→m; น ญ ณ ร ล ฬ→n; ง→ng; stops k/t/p; glides j/w. */
export type FinalClass = "none" | "m" | "n" | "ng" | "k" | "t" | "p" | "j" | "w";

/** open = low vowels (อา แอ ออ …), mid = เอ โอ เออ, close = อี อู อือ (+ diphthongs that start high), none = no vowel. */
export type VowelClass = "open" | "mid" | "close" | "none";

export interface ConsonantInfo {
  letter: string;
  sound: Phoneme;
  manner: Manner;
  voiced: boolean;
  aspirated: boolean;
  pressure: PressureClass;
  /** Initial ญ: /j/ in Standard Thai, /ɲ/ in Isan/Northern Thai. */
  dialectNasal: boolean;
}

export interface SyllableLabel {
  /** The syllable as given. */
  syllable: string;
  /** Letters that make the initial sound, e.g. "ปล", "หม", "ทร". */
  initialLetters: string;
  /** The sounding initial consonant (ห นำ / อ นำ → the second letter; cluster → the first). */
  initial: ConsonantInfo;
  /** Second consonant of a true cluster (ร ล ว), else null. */
  cluster: Phoneme | null;
  /** Vowel name in Thai, e.g. "อา", "อำ", "เอือ"; "none" for an isolated consonant (phinthu ฺ). */
  vowel: string;
  vowelClass: VowelClass;
  /** True when no vowel was written (lone consonant → อะ, two consonants → โอะ, Cร → ออน). */
  implicitVowel: boolean;
  final: FinalClass;
  nasalInitial: boolean;
  nasalVowel: boolean;
  nasalFinal: boolean;
  dialectNasal: boolean;
  /** Any nasal sound in the syllable (initial, อำ, final, or dialect-nasal ญ). */
  nasal: boolean;
}

export interface WordLabel {
  syllables: SyllableLabel[];
  nasal: boolean;
  nasalInitial: boolean;
  nasalVowel: boolean;
  nasalFinal: boolean;
  dialectNasal: boolean;
}

export class ThaiSyllableError extends Error {
  constructor(syllable: string, reason: string) {
    super(`อ่านพยางค์ "${syllable}" ไม่ได้: ${reason} — เขียนคำอ่านทีละพยางค์ คั่นด้วย - เช่น ตลาด → ตะ-หลาด`);
    this.name = "ThaiSyllableError";
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Consonant tables

type Row = [sound: Phoneme, manner: Manner, voiced: boolean, aspirated: boolean];
const P = (sound: Phoneme): Row => [sound, "plosive", false, false];
const PH = (sound: Phoneme): Row => [sound, "plosive", false, true];
const PV = (sound: Phoneme): Row => [sound, "plosive", true, false];

const INITIAL: Record<string, Row> = {
  ก: P("k"), ข: PH("kʰ"), ฃ: PH("kʰ"), ค: PH("kʰ"), ฅ: PH("kʰ"), ฆ: PH("kʰ"),
  ง: ["ŋ", "nasal", true, false],
  จ: ["tɕ", "affricate", false, false], ฉ: ["tɕʰ", "affricate", false, true], ช: ["tɕʰ", "affricate", false, true],
  ฌ: ["tɕʰ", "affricate", false, true],
  ซ: ["s", "fricative", false, false], ศ: ["s", "fricative", false, false], ษ: ["s", "fricative", false, false],
  ส: ["s", "fricative", false, false],
  ญ: ["j", "approximant", true, false], ย: ["j", "approximant", true, false],
  ฎ: PV("d"), ด: PV("d"), ฏ: P("t"), ต: P("t"),
  // ฑ is /tʰ/ in most words but /d/ in a few (บัณฑิต) — write such words with ด in the pronunciation spelling.
  ฐ: PH("tʰ"), ฑ: PH("tʰ"), ฒ: PH("tʰ"), ถ: PH("tʰ"), ท: PH("tʰ"), ธ: PH("tʰ"),
  ณ: ["n", "nasal", true, false], น: ["n", "nasal", true, false],
  บ: PV("b"), ป: P("p"), ผ: PH("pʰ"), พ: PH("pʰ"), ภ: PH("pʰ"),
  ฝ: ["f", "fricative", false, false], ฟ: ["f", "fricative", false, false],
  ม: ["m", "nasal", true, false],
  ร: ["r", "approximant", true, false], ล: ["l", "approximant", true, false], ฬ: ["l", "approximant", true, false],
  ว: ["w", "approximant", true, false],
  ห: ["h", "glottal", false, false], ฮ: ["h", "glottal", false, false],
  อ: ["ʔ", "glottal", false, false],
};

const FINAL: Record<string, Exclude<FinalClass, "none">> = {};
for (const c of "กขฃคฅฆ") FINAL[c] = "k";
for (const c of "จฉชซฌฎฏฐฑฒดตถทธศษส") FINAL[c] = "t";
for (const c of "บปผฝพฟภ") FINAL[c] = "p";
for (const c of "ญณนรลฬ") FINAL[c] = "n";
FINAL["ม"] = "m";
FINAL["ง"] = "ng";
FINAL["ย"] = "j";
FINAL["ว"] = "w";

function pressureOf(sound: Phoneme, manner: Manner): PressureClass {
  if (manner === "nasal") return "nasal";
  if (sound === "ʔ") return "glottal";
  if (manner === "approximant" || sound === "h") return "low";
  return "high"; // plosive, affricate, oral fricative
}

/** Phonetic facts and pressure class of one Thai consonant letter as a syllable INITIAL. */
export function consonantInfo(letter: string): ConsonantInfo {
  const row = INITIAL[letter];
  if (!row) throw new ThaiSyllableError(letter, "ไม่ใช่พยัญชนะไทย");
  const [sound, manner, voiced, aspirated] = row;
  return { letter, sound, manner, voiced, aspirated, pressure: pressureOf(sound, manner), dialectNasal: letter === "ญ" };
}

const isConsonant = (ch: string | undefined): ch is string => ch !== undefined && INITIAL[ch] !== undefined;

/** ห นำ: ห before a low-class sonorant gives that sonorant's sound and tone class. */
const LEADING_H = new Set(["ง", "ญ", "น", "ม", "ย", "ร", "ล", "ว"]);
/** True clusters (native + common loanword ones): both consonants are pronounced. */
const TRUE_CLUSTERS = new Set([
  "กร", "กล", "กว", "ขร", "ขล", "ขว", "คร", "คล", "คว", "ตร", "ปร", "ปล", "พร", "พล", "ผล",
  "บร", "บล", "ดร", "ฟร", "ฟล",
]);
/** False clusters: ร is silent (จริง, สร้าง, ศรี, ไซร้). ทร is handled apart (sounds /s/). */
const SILENT_R = new Set(["จร", "ซร", "ศร", "สร"]);

// ---------------------------------------------------------------------------------------------------------------
// Normalisation: tones, decomposed อำ, การันต์

const TONE_MARKS = /[่-๋]/g;

function normalise(raw: string): string {
  return raw
    .normalize("NFC")
    .trim()
    .replace(TONE_MARKS, "")
    .replace(/ํา/g, "ำ"); // ํ + า → ำ
}

/**
 * Removes letters silenced by ์ (การันต์): the letter carrying it, with a vowel ิ/ุ written under/over it
 * (ศักดิ์, พันธุ์). When the silenced letter follows two consonants in a row (จันทร์, ศาสตร์, ลักษณ์), the letter
 * just before it is silent too. อ ว ย are not counted as consonants for that rule because they also spell vowels.
 */
function dropSilent(s: string): string {
  let out = s;
  for (;;) {
    const m = /([ก-ฮ])[ิุ]?์/.exec(out);
    if (!m) return out;
    let start = m.index;
    const before = out[start - 1];
    const twoBefore = out[start - 2];
    const consonantOnly = (ch: string | undefined) => isConsonant(ch) && !"อวย".includes(ch);
    if (consonantOnly(before) && consonantOnly(twoBefore)) start -= 1;
    out = out.slice(0, start) + out.slice(m.index + m[0].length);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Vowel patterns

interface RestMatch {
  vowel: string;
  final: string | null;
  /** The vowel is spelled with a mark/letter (not implicit). */
  explicit: boolean;
  /** Which implicit reading, if any. */
  implicit: null | "a" | "o" | "orn";
}

const VOWEL_CLASS: Record<string, VowelClass> = {
  อะ: "open", อา: "open", แอะ: "open", แอ: "open", เอาะ: "open", ออ: "open", ไอ: "open", ใอ: "open", เอา: "open",
  อำ: "open",
  เอะ: "mid", เอ: "mid", โอะ: "mid", โอ: "mid", เออะ: "mid", เออ: "mid",
  อิ: "close", อี: "close", อึ: "close", อือ: "close", อุ: "close", อู: "close",
  เอียะ: "close", เอีย: "close", เอือะ: "close", เอือ: "close", อัวะ: "close", อัว: "close",
  none: "none",
};

const F = "([ก-ฮ])";
type Pattern = [RegExp, string, RestMatch["implicit"]?];

/** Patterns of what follows the initial consonant(s), by leading vowel. Group 1 (if any) = final letter. */
const PATTERNS: Record<string, Pattern[]> = {
  "": [
    [/^ะ$/, "อะ"],
    [/^ัวะ$/, "อัวะ"],
    [/^ัว$/, "อัว"],
    [new RegExp(`^ั${F}$`), "อะ"],
    [new RegExp(`^ว${F}$`), "อัว"], // closed อัว is written with ว alone: สวน ขวด ช่วย
    [/^า$/, "อา"],
    [new RegExp(`^า${F}$`), "อา"],
    [/^ำ$/, "อำ"],
    [new RegExp(`^ิ${F}?$`), "อิ"],
    [new RegExp(`^ี${F}?$`), "อี"],
    [new RegExp(`^ึ${F}?$`), "อึ"],
    [/^ือ$/, "อือ"],
    [new RegExp(`^ื${F}$`), "อือ"],
    [new RegExp(`^ุ${F}?$`), "อุ"],
    [new RegExp(`^ู${F}?$`), "อู"],
    [/^อ$/, "ออ"],
    [new RegExp(`^อ${F}$`), "ออ"],
    [new RegExp(`^็อ${F}$`), "เอาะ"], // ล็อก
    [/^็$/, "เอาะ"], // ก็
    [/^รร$/, "อะ"], // ร หัน: สรร → สัน (final น added in matchRest)
    [new RegExp(`^รร${F}$`), "อะ"], // ธรรม → ธัม
    [/^ร$/, "ออ", "orn"], // พร, ละคร → ออน
    [new RegExp(`^${F}$`), "โอะ", "o"], // กบ นก ส้ม
    [/^$/, "อะ", "a"], // lone consonant: implicit อะ (ต-ลาด)
  ],
  เ: [
    [/^$/, "เอ"],
    [/^ะ$/, "เอะ"],
    [new RegExp(`^็${F}$`), "เอะ"],
    [/^าะ$/, "เอาะ"],
    [/^า$/, "เอา"],
    [/^อะ$/, "เออะ"],
    [/^อ$/, "เออ"],
    [new RegExp(`^ิ${F}$`), "เออ"], // เดิน
    [/^ียะ$/, "เอียะ"],
    [new RegExp(`^ีย${F}?$`), "เอีย"],
    [/^ือะ$/, "เอือะ"],
    [new RegExp(`^ือ${F}?$`), "เอือ"],
    [/^(ย)$/, "เออ"], // เลย = เออ + ย
    [new RegExp(`^${F}$`), "เอ"],
  ],
  แ: [
    [/^$/, "แอ"],
    [/^ะ$/, "แอะ"],
    [new RegExp(`^็${F}$`), "แอะ"],
    [new RegExp(`^${F}$`), "แอ"],
  ],
  โ: [
    [/^$/, "โอ"],
    [/^ะ$/, "โอะ"],
    [new RegExp(`^${F}$`), "โอ"],
  ],
  ใ: [[/^$/, "ใอ"]],
  ไ: [[/^$/, "ไอ"]],
};

function matchRest(lead: string, rest: string): RestMatch | null {
  for (const [re, vowel, implicit] of PATTERNS[lead] ?? []) {
    const m = re.exec(rest);
    if (!m) continue;
    let final: string | null = m[1] ?? null;
    if (vowel === "อะ" && rest === "รร") final = "น"; // สรร = สัน
    if (implicit === "orn") final = "ร";
    if (final !== null && FINAL[final] === undefined) return null; // อ ห ฮ are never finals
    return { vowel, final, explicit: lead !== "" || implicit === undefined, implicit: implicit ?? null };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Syllable parser

interface Candidate {
  letters: string;
  initial: ConsonantInfo;
  cluster: Phoneme | null;
  match: RestMatch;
  /** Lower wins. */
  rank: number;
}

/** Two-letter initials that can start `core`: ห นำ, อ นำ (อย), true clusters, false clusters. */
function twoLetterInitial(core: string): { initial: ConsonantInfo; cluster: Phoneme | null } | null {
  const [a, b] = [core[0], core[1]];
  if (!isConsonant(a) || !isConsonant(b)) return null;
  const pair = a + b;
  if (a === "ห" && LEADING_H.has(b)) return { initial: consonantInfo(b), cluster: null };
  if (pair === "อย") return { initial: consonantInfo("ย"), cluster: null };
  if (pair === "ทร") return { initial: { ...consonantInfo("ซ"), letter: "ท" }, cluster: null };
  if (SILENT_R.has(pair)) return { initial: consonantInfo(a), cluster: null };
  if (TRUE_CLUSTERS.has(pair)) return { initial: consonantInfo(a), cluster: consonantInfo(b).sound };
  return null;
}

function parse(syllable: string): Omit<SyllableLabel, "syllable"> {
  const normal = dropSilent(normalise(syllable));
  if (normal === "") throw new ThaiSyllableError(syllable, "ว่างเปล่า");
  if (/[ฤฦๅๆฯ]/.test(normal)) throw new ThaiSyllableError(syllable, "มี ฤ ฦ ๆ หรือ ฯ ให้เขียนตามเสียงอ่าน");
  if (!/^[ก-๎]+$/.test(normal)) throw new ThaiSyllableError(syllable, "มีตัวอักษรที่ไม่ใช่ภาษาไทย");

  // Isolated consonant sound: one consonant + phinthu (ปฺ = เสียง ป ไม่มีสระ).
  if (/^[ก-ฮ]ฺ$/.test(normal)) {
    const initial = consonantInfo(normal[0]);
    return finish(normal[0], initial, null, { vowel: "none", final: null, explicit: true, implicit: null });
  }

  const lead = "เแโใไ".includes(normal[0]) ? normal[0] : "";
  const core = normal.slice(lead.length);
  if (!isConsonant(core[0])) throw new ThaiSyllableError(syllable, "ไม่มีพยัญชนะต้น");

  const candidates: Candidate[] = [];
  const two = twoLetterInitial(core);
  if (two) {
    const match = matchRest(lead, core.slice(2));
    const wCluster = core[1] === "ว";
    // A ว after the initial before a final with no vowel is the vowel อัว (ขวด, ห่วง), never a ว-cluster + โอะ.
    if (match && !(wCluster && match.implicit === "o")) {
      let rank: number;
      if (match.explicit && !(wCluster && lead !== "" && core.length === 2)) rank = 1;
      else if (match.implicit === "a") rank = 5;
      else rank = 3; // implicit โอะ/ออน (หมด, กรด) or a ว-cluster carried only by a leading vowel (ไกว)
      candidates.push({ letters: core.slice(0, 2), initial: two.initial, cluster: two.cluster, match, rank });
    }
  }
  const single = matchRest(lead, core.slice(1));
  if (single) {
    candidates.push({
      letters: core[0],
      initial: consonantInfo(core[0]),
      cluster: null,
      match: single,
      rank: single.implicit === "a" ? 6 : 2,
    });
  }
  if (candidates.length === 0) throw new ThaiSyllableError(syllable, "ไม่ตรงรูปพยางค์เดียว (อาจเป็นสองพยางค์)");
  candidates.sort((a, b) => a.rank - b.rank);
  const best = candidates[0];
  return finish(best.letters, best.initial, best.cluster, best.match);
}

function finish(letters: string, initial: ConsonantInfo, cluster: Phoneme | null, m: RestMatch): Omit<SyllableLabel, "syllable"> {
  const final: FinalClass = m.final === null ? "none" : FINAL[m.final];
  const nasalInitial = initial.manner === "nasal";
  const nasalVowel = m.vowel === "อำ";
  const nasalFinal = final === "m" || final === "n" || final === "ng";
  const dialectNasal = initial.dialectNasal;
  return {
    initialLetters: letters,
    initial,
    cluster,
    vowel: m.vowel,
    vowelClass: VOWEL_CLASS[m.vowel],
    implicitVowel: m.implicit !== null,
    final,
    nasalInitial,
    nasalVowel,
    nasalFinal,
    dialectNasal,
    nasal: nasalInitial || nasalVowel || nasalFinal || dialectNasal,
  };
}

/** Labels one syllable written as pronounced (tone marks allowed and ignored). Throws ThaiSyllableError if unsure. */
export function labelSyllable(syllable: string): SyllableLabel {
  return { syllable, ...parse(syllable) };
}

/** "ตะ-หลาด" → ["ตะ", "หลาด"]. Empty pieces are an error (a typo like "ปา--ปา"). */
export function splitSyllables(split: string): string[] {
  const parts = split.split("-").map((p) => p.trim());
  if (parts.some((p) => p === "")) throw new ThaiSyllableError(split, "มีพยางค์ว่าง (ขีด - ซ้อนหรือเกิน)");
  return parts;
}

/** Labels a word or short sentence from its explicit syllable split. Nasal = any syllable has a nasal sound. */
export function labelWord(split: string | readonly string[]): WordLabel {
  const parts = typeof split === "string" ? splitSyllables(split) : [...split];
  if (parts.length === 0) throw new ThaiSyllableError(String(split), "ไม่มีพยางค์");
  const syllables = parts.map(labelSyllable);
  const any = (k: "nasal" | "nasalInitial" | "nasalVowel" | "nasalFinal" | "dialectNasal") => syllables.some((s) => s[k]);
  return {
    syllables,
    nasal: any("nasal"),
    nasalInitial: any("nasalInitial"),
    nasalVowel: any("nasalVowel"),
    nasalFinal: any("nasalFinal"),
    dialectNasal: any("dialectNasal"),
  };
}

/** Letters that spell a nasal sound in some position (ม น ง ญ ณ and ำ). Used as a belt-and-braces check on oral items. */
export const NASAL_LETTERS = /[มนงญณำ]/;
