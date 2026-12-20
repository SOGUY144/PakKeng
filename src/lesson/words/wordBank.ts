/**
 * Word bank for the lesson ladder (brief 4.6 + 4.7): 6 target consonants × 4 rungs
 * (isolated sound → syllable → word → short sentence) + a few "mixed" words that contain a nasal sound.
 *
 * PROTOTYPE DEFAULTS — the word list, the pictures and every threshold offset must be reviewed by the speech
 * therapist before any child uses them (docs/WORDS.md has the full table for review). Nothing here is validated.
 *
 * Only `id, text, say (syllable split), pic, rung, target` and the author's expectation `oral` are typed by hand.
 * Every phonological label (nasal flags, pressure, vowel class, offset) is computed by the labeller; a test checks
 * that the hand-written `oral` agrees with it.
 */
import { consonantInfo, labelWord, splitSyllables, type PressureClass, type VowelClass, type WordLabel, type Phoneme } from "./thaiSyllable";
import { dominantVowelClass, thresholdFor, wordOffset, type ThresholdSettings, type WordThreshold } from "./thresholds";

/** Brief 4.6 high-pressure set. Each letter stands for its sound: ส covers ซ ศ ษ, ช covers ฉ, ฟ covers ฝ. */
export type TargetConsonant = "ป" | "ต" | "ก" | "ส" | "ช" | "ฟ";
export const TARGETS: readonly TargetConsonant[] = ["ป", "ต", "ก", "ส", "ช", "ฟ"];

export const TARGET_INFO: Readonly<Record<TargetConsonant, { sound: Phoneme; key: string }>> = {
  ป: { sound: consonantInfo("ป").sound, key: "p" },
  ต: { sound: consonantInfo("ต").sound, key: "t" },
  ก: { sound: consonantInfo("ก").sound, key: "k" },
  ส: { sound: consonantInfo("ส").sound, key: "s" },
  ช: { sound: consonantInfo("ช").sound, key: "ch" },
  ฟ: { sound: consonantInfo("ฟ").sound, key: "f" },
};

/** 1 = เสียงเดี่ยว, 2 = พยางค์, 3 = คำ, 4 = ประโยค */
export type Rung = 1 | 2 | 3 | 4;

/** What an author types. `say` = pronunciation split (คำอ่าน), e.g. "ตะ-หลาด" for ตลาด. */
export interface RawWordItem {
  id: string;
  text: string;
  say: string;
  pic: string;
  rung: Rung;
  target: TargetConsonant;
  /** The author's expectation; a test proves the labeller agrees. */
  oral: boolean;
  /** Short adult-facing note (rung 1 only). */
  note?: string;
}

export interface WordItem {
  id: string;
  /** What the child sees. */
  text: string;
  /** Pronunciation syllables, e.g. ["ตะ", "หลาด"]. */
  syllables: string[];
  /** The same joined with "-". */
  split: string;
  /** Picture hint (emoji). */
  pic: string;
  rung: Rung;
  target: TargetConsonant;
  note?: string;
  /** Full labeller output. */
  label: WordLabel;
  nasal: boolean;
  nasalInitial: boolean;
  nasalVowel: boolean;
  nasalFinal: boolean;
  dialectNasal: boolean;
  /** Pressure class of the target consonant. */
  pressure: PressureClass;
  /** Syllables that start with a high-pressure (oral pressure) consonant. */
  pressureLoad: number;
  vowelClass: VowelClass;
  /** Default nasalance allowance from the vowels (percentage points, prototype). See thresholds.ts. */
  thresholdOffset: number;
}

const SOUND_NOTE: Record<TargetConsonant, string> = {
  ป: "เสียง ป อย่างเดียว ไม่มีสระ",
  ต: "เสียง ต อย่างเดียว ไม่มีสระ",
  ก: "เสียง ก อย่างเดียว ไม่มีสระ",
  ส: "เสียง ส ลากยาว ไม่มีสระ",
  ช: "เสียง ช อย่างเดียว ไม่มีสระ",
  ฟ: "เสียง ฟ ลากยาว ไม่มีสระ",
};

const SOUND_PIC: Record<TargetConsonant, string> = { ป: "🍿", ต: "⏱️", ก: "🐓", ส: "🐍", ช: "🚂", ฟ: "🐱" };

/** Rungs 1–2 are generated the same way for every target: bare sound, sound ×3, then CV with อา / อี / อู. */
function soundAndSyllables(t: TargetConsonant): RawWordItem[] {
  const k = TARGET_INFO[t].key;
  return [
    { id: `${k}-sound`, text: t, say: `${t}ฺ`, pic: SOUND_PIC[t], rung: 1, target: t, oral: true, note: SOUND_NOTE[t] },
    {
      id: `${k}-sound-x3`,
      text: `${t} ${t} ${t}`,
      say: `${t}ฺ-${t}ฺ-${t}ฺ`,
      pic: SOUND_PIC[t],
      rung: 1,
      target: t,
      oral: true,
      note: `${SOUND_NOTE[t]} 3 ครั้ง`,
    },
    // Mouth-shape pictures: open (อา), spread (อี), rounded (อู).
    { id: `${k}-syl-aa`, text: `${t}า`, say: `${t}า`, pic: "😮", rung: 2, target: t, oral: true },
    { id: `${k}-syl-ii`, text: `${t}ี`, say: `${t}ี`, pic: "😁", rung: 2, target: t, oral: true },
    { id: `${k}-syl-uu`, text: `${t}ู`, say: `${t}ู`, pic: "😗", rung: 2, target: t, oral: true },
  ];
}

type W = [id: string, text: string, say: string, pic: string];
const words = (t: TargetConsonant, rung: 3 | 4, oral: boolean, list: W[]): RawWordItem[] =>
  list.map(([id, text, say, pic]) => ({ id, text, say, pic, rung, target: t, oral }));

export const RAW_WORD_BANK: readonly RawWordItem[] = [
  // ป /p/
  ...soundAndSyllables("ป"),
  ...words("ป", 3, true, [
    ["p-word-fish", "ปลา", "ปลา", "🐟"],
    ["p-word-duck", "เป็ด", "เป็ด", "🦆"],
    ["p-word-mouth", "ปาก", "ปาก", "👄"],
    ["p-word-door", "ประตู", "ประ-ตู", "🚪"],
    ["p-word-pen", "ปากกา", "ปาก-กา", "🖊️"],
  ]),
  ...words("ป", 3, false, [["p-mixed-goldfish", "ปลาทอง", "ปลา-ทอง", "🐠"]]),
  ...words("ป", 4, true, [
    ["p-sent-fish-sea", "ปลาไปทะเล", "ปลา-ไป-ทะ-เล", "🐟"],
    ["p-sent-close-door", "พ่อปิดประตู", "พ่อ-ปิด-ประ-ตู", "🚪"],
  ]),

  // ต /t/
  ...soundAndSyllables("ต"),
  ...words("ต", 3, true, [
    ["t-word-turtle", "เต่า", "เต่า", "🐢"],
    ["t-word-doll", "ตุ๊กตา", "ตุ๊ก-ตา", "🧸"],
    ["t-word-basket", "ตะกร้า", "ตะ-กร้า", "🧺"],
    ["t-word-market", "ตลาด", "ตะ-หลาด", "🏪"],
    ["t-word-nail", "ตะปู", "ตะ-ปู", "🔩"],
  ]),
  ...words("ต", 3, false, [["t-mixed-tree", "ต้นไม้", "ต้น-ไม้", "🌳"]]),
  ...words("ต", 4, true, [
    ["t-sent-look-doll", "ตาดูตุ๊กตา", "ตา-ดู-ตุ๊ก-ตา", "🧸"],
    ["t-sent-turtle-market", "เต่าไปตลาด", "เต่า-ไป-ตะ-หลาด", "🐢"],
  ]),

  // ก /k/
  ...soundAndSyllables("ก"),
  ...words("ก", 3, true, [
    ["k-word-chicken", "ไก่", "ไก่", "🐔"],
    ["k-word-frog", "กบ", "กบ", "🐸"],
    ["k-word-banana", "กล้วย", "กล้วย", "🍌"],
    ["k-word-glass", "แก้ว", "แก้ว", "🥛"],
    ["k-word-bag", "กระเป๋า", "กระ-เป๋า", "🎒"],
  ]),
  ...words("ก", 3, false, [["k-mixed-shrimp", "กุ้ง", "กุ้ง", "🦐"]]),
  ...words("ก", 4, true, [
    ["k-sent-chicken-island", "ไก่ไปเกาะ", "ไก่-ไป-เกาะ", "🐔"],
    ["k-sent-frog-jump", "กบกระโดด", "กบ-กระ-โดด", "🐸"],
  ]),

  // ส /s/ (ส ซ ศ ษ)
  ...soundAndSyllables("ส"),
  ...words("ส", 3, true, [
    ["s-word-tiger", "เสือ", "เสือ", "🐯"],
    ["s-word-shirt", "เสื้อ", "เสื้อ", "👕"],
    ["s-word-pineapple", "สับปะรด", "สับ-ปะ-รด", "🍍"],
    ["s-word-soup", "ซุป", "ซุป", "🍲"],
    ["s-word-pavilion", "ศาลา", "ศา-ลา", "🛖"],
  ]),
  ...words("ส", 3, false, [["s-mixed-orange", "ส้ม", "ส้ม", "🍊"]]),
  ...words("ส", 4, true, [
    ["s-sent-tiger-shirt", "เสือใส่เสื้อ", "เสือ-ใส่-เสื้อ", "🐯"],
    ["s-sent-buy-soup", "พี่ซื้อซุป", "พี่-ซื้อ-ซุป", "🍲"],
  ]),

  // ช /tɕʰ/ (ช ฉ)
  ...soundAndSyllables("ช"),
  ...words("ช", 3, true, [
    ["ch-word-outfit", "ชุด", "ชุด", "👗"],
    ["ch-word-rope", "เชือก", "เชือก", "🪢"],
    ["ch-word-cheese", "ชีส", "ชีส", "🧀"],
    ["ch-word-chalk", "ชอล์ก", "ชอล์ก", "🖍️"],
    ["ch-word-green-tea", "ชาเขียว", "ชา-เขียว", "🍵"],
  ]),
  ...words("ช", 3, false, [["ch-mixed-elephant", "ช้าง", "ช้าง", "🐘"]]),
  ...words("ช", 4, true, [
    ["ch-sent-like-cheese", "พี่ชอบชีส", "พี่-ชอบ-ชีส", "🧀"],
    ["ch-sent-wipe-table", "ช่วยเช็ดโต๊ะ", "ช่วย-เช็ด-โต๊ะ", "🧽"],
  ]),

  // ฟ /f/ (ฟ ฝ)
  ...soundAndSyllables("ฟ"),
  ...words("ฟ", 3, true, [
    ["f-word-fire", "ไฟ", "ไฟ", "🔥"],
    ["f-word-gourd", "ฟัก", "ฟัก", "🥒"],
    ["f-word-torch", "ไฟฉาย", "ไฟ-ฉาย", "🔦"],
    ["f-word-lightning", "ฟ้าผ่า", "ฟ้า-ผ่า", "⚡"],
    ["f-word-pod", "ฝัก", "ฝัก", "🫛"],
  ]),
  ...words("ฟ", 3, false, [["f-mixed-tooth", "ฟัน", "ฟัน", "🦷"]]),
  ...words("ฟ", 4, true, [
    ["f-sent-blue-light", "ไฟสีฟ้า", "ไฟ-สี-ฟ้า", "💡"],
    ["f-sent-torch-fell", "ไฟฉายตก", "ไฟ-ฉาย-ตก", "🔦"],
  ]),
];

function build(raw: RawWordItem): WordItem {
  const syllables = splitSyllables(raw.say);
  const label = labelWord(syllables);
  return {
    id: raw.id,
    text: raw.text,
    syllables,
    split: syllables.join("-"),
    pic: raw.pic,
    rung: raw.rung,
    target: raw.target,
    ...(raw.note === undefined ? {} : { note: raw.note }),
    label,
    nasal: label.nasal,
    nasalInitial: label.nasalInitial,
    nasalVowel: label.nasalVowel,
    nasalFinal: label.nasalFinal,
    dialectNasal: label.dialectNasal,
    pressure: consonantInfo(raw.target).pressure,
    pressureLoad: label.syllables.filter((s) => s.initial.pressure === "high").length,
    vowelClass: dominantVowelClass(label),
    thresholdOffset: wordOffset(label),
  };
}

/** The bank, labelled. Order = targets in TARGETS order, then rung, then authoring order. */
export const WORD_BANK: readonly WordItem[] = RAW_WORD_BANK.map(build);

const BY_ID = new Map(WORD_BANK.map((w) => [w.id, w]));

export function getItem(id: string): WordItem | undefined {
  return BY_ID.get(id);
}

/** Per-word threshold by item id (for the lesson flow); null for an unknown id. See thresholds.ts. */
export function thresholdForId(id: string, settings: ThresholdSettings = {}): WordThreshold | null {
  const item = BY_ID.get(id);
  return item ? thresholdFor(item, settings) : null;
}
