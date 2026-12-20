/**
 * The lesson ladder (brief 4.7): per target consonant, เสียงเดี่ยว → พยางค์ → คำ → ประโยค.
 * Pure functions over the word bank; which items a child practises is the therapist's plan (agent #8's storage).
 */
import type { SyllableLabel } from "../words/thaiSyllable";
import { getItem, WORD_BANK, type Rung, type TargetConsonant, TARGET_INFO, type WordItem } from "../words/wordBank";

export const RUNGS: readonly Rung[] = [1, 2, 3, 4];

export const RUNG_LABEL: Readonly<Record<Rung, string>> = {
  1: "เสียงเดี่ยว",
  2: "พยางค์",
  3: "คำ",
  4: "ประโยค",
};

export interface LadderOptions {
  /** Mixed words (with a nasal sound) are left out unless the therapist allows them. Default false. */
  includeNasal?: boolean;
  bank?: readonly WordItem[];
}

export interface LadderStep {
  rung: Rung;
  label: string;
  items: WordItem[];
}

/** Items of one target on one rung, in bank order. */
export function itemsAt(target: TargetConsonant, rung: Rung, opts: LadderOptions = {}): WordItem[] {
  const bank = opts.bank ?? WORD_BANK;
  return bank.filter((w) => w.target === target && w.rung === rung && (opts.includeNasal === true || !w.nasal));
}

export function ladderFor(target: TargetConsonant, opts: LadderOptions = {}): LadderStep[] {
  return RUNGS.map((rung) => ({ rung, label: RUNG_LABEL[rung], items: itemsAt(target, rung, opts) }));
}

/** The first level for home: rung 1 of every target (no nasal sound anywhere — enforced by tests). */
export function firstLevelItems(bank: readonly WordItem[] = WORD_BANK): WordItem[] {
  return bank.filter((w) => w.rung === 1 && !w.nasal);
}

// ---------------------------------------------------------------------------------------------------------------
// easierItem

/** Tone-free key of a syllable: sounds, vowel, final. ปา and ป้า share a key. */
export function syllableKey(s: SyllableLabel): string {
  return `${s.initial.sound}${s.cluster ?? ""}|${s.vowel}|${s.final}`;
}

export function itemKeys(w: WordItem): string[] {
  return w.label.syllables.map(syllableKey);
}

/** True when `inner` appears as a contiguous run inside `outer` (equal counts as contained). */
export function containsRun(outer: readonly string[], inner: readonly string[]): boolean {
  if (inner.length === 0 || inner.length > outer.length) return false;
  for (let i = 0; i + inner.length <= outer.length; i++) {
    if (inner.every((k, j) => outer[i + j] === k)) return true;
  }
  return false;
}

/** Vowel quality without length: อุ and อู are both "u". */
const QUALITY: Record<string, string> = {
  อะ: "a", อา: "a", อิ: "i", อี: "i", อึ: "ɯ", อือ: "ɯ", อุ: "u", อู: "u",
  เอะ: "e", เอ: "e", แอะ: "ɛ", แอ: "ɛ", โอะ: "o", โอ: "o", เอาะ: "ɔ", ออ: "ɔ", เออะ: "ɤ", เออ: "ɤ",
  เอียะ: "ia", เอีย: "ia", เอือะ: "ɯa", เอือ: "ɯa", อัวะ: "ua", อัว: "ua",
  ไอ: "aj", ใอ: "aj", เอา: "aw", อำ: "am", none: "none",
};

/** The first syllable that starts with the item's target sound. */
function targetSyllable(w: WordItem): SyllableLabel {
  const sound = TARGET_INFO[w.target].sound;
  return w.label.syllables.find((s) => s.initial.sound === sound) ?? w.label.syllables[0];
}

function similarity(from: WordItem, cand: WordItem): number {
  if (containsRun(itemKeys(from), itemKeys(cand))) return 0 - cand.syllables.length / 100; // longer contained run first
  const a = targetSyllable(from);
  const b = targetSyllable(cand);
  if (a.vowel === b.vowel) return 1;
  if (QUALITY[a.vowel] === QUALITY[b.vowel]) return 2;
  if (a.vowelClass === b.vowelClass) return 3;
  return 4;
}

/**
 * One rung back on the same target (brief 4.4 step 5: "ไม่ผ่าน 3 ครั้งติด ถอยไปขั้นที่ง่ายกว่า").
 * Picks the most similar ORAL item: a part of the current item (sentence → a word in it) first, then the same vowel
 * on the target consonant, then the same vowel quality (อุ ≈ อู), then the same vowel class, then bank order.
 * Returns null for rung 1 (nothing easier — the caller should tell the therapist) and for unknown ids.
 * `bank` lets the caller restrict choices (e.g. to the child's plan); if nothing fits there, null.
 */
export function easierItem(itemId: string, bank: readonly WordItem[] = WORD_BANK): WordItem | null {
  const item = bank.find((w) => w.id === itemId) ?? getItem(itemId);
  if (!item || item.rung === 1) return null;
  const rung = (item.rung - 1) as Rung;
  const cands = bank.filter((w) => w.target === item.target && w.rung === rung && !w.nasal);
  let best: WordItem | null = null;
  let bestScore = Infinity;
  for (const c of cands) {
    const s = similarity(item, c);
    if (s < bestScore) {
      best = c;
      bestScore = s;
    }
  }
  return best;
}
