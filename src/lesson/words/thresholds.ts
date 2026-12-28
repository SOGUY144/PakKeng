/**
 * Per-word pass thresholds (brief 4.6: "เกณฑ์แยกรายคำ เพราะสระ อี อู ให้ค่าสูงกว่าสระ อา โดยธรรมชาติ").
 *
 * Direction is from the literature: high vowels raise nasalance even in typical speakers — sustained /i/ above every
 * other vowel and /u/ above the low vowels (Lewis, Watterson & Quint 2000, Cleft Palate Craniofac J 37:584–589).
 * The SIZE of each offset below is a PROTOTYPE DEFAULT chosen by us, not a measured Thai norm: the therapist must
 * review it and can change it per child and per word. No value here is clinically validated.
 *
 * Units follow the existing plan (src/data/schema.ts Plan.oralThreshold): "oral share at least X %", i.e. the word
 * passes when nasalance ≤ 100 − X. An offset of +6 lets a close-vowel word through with 6 points more nasalance.
 */
import { DEFAULT_PLAN, PLAN_LIMITS } from "../../data/planDefaults";
import type { SyllableLabel, VowelClass, WordLabel } from "./thaiSyllable";

/** Extra nasalance (percentage points) allowed by vowel class. Prototype defaults — therapist-editable. */
export const DEFAULT_VOWEL_OFFSETS: Readonly<Record<VowelClass, number>> = {
  open: 0, // อา แอ ออ อะ ไอ เอา …
  mid: 3, // เอ โอ เออ
  close: 6, // อี อู อือ อิ อุ อึ และสระประสม เอีย เอือ อัว
  none: 0, // isolated consonant: no vowel, nasalance does not apply
};

export type VowelOffsets = Readonly<Record<VowelClass, number>>;

/** Offset of one syllable. */
export function syllableOffset(s: SyllableLabel, offsets: VowelOffsets = DEFAULT_VOWEL_OFFSETS): number {
  return offsets[s.vowelClass];
}

/**
 * Default offset of a word or sentence: the mean of its voiced syllables' offsets, rounded — nasalance is measured
 * over the whole utterance, so a sentence with one อี among four อา gets a small allowance, not the full +6.
 */
export function wordOffset(label: WordLabel, offsets: VowelOffsets = DEFAULT_VOWEL_OFFSETS): number {
  const voiced = label.syllables.filter((s) => s.vowelClass !== "none");
  if (voiced.length === 0) return 0;
  return Math.round(voiced.reduce((n, s) => n + syllableOffset(s, offsets), 0) / voiced.length);
}

/** The most frequent vowel class among voiced syllables; ties go to the closer (higher) vowel. "none" if no vowel. */
export function dominantVowelClass(label: WordLabel): VowelClass {
  const order: VowelClass[] = ["close", "mid", "open"];
  let best: VowelClass = "none";
  let bestCount = 0;
  for (const c of order) {
    const n = label.syllables.filter((s) => s.vowelClass === c).length;
    if (n > bestCount) {
      best = c;
      bestCount = n;
    }
  }
  return best;
}

/**
 * - "oral-nasalance": an oral word; passes when oral share ≥ oralAtLeast (nasalance ≤ maxNasalance).
 * - "nasal-airflow": an isolated voiceless sound (rung 1) — nasalance needs voicing, so the measure is nasal airflow.
 *   The airflow value is not in the web app yet (protocol v2 is waiting for firmware), so there is NO automatic
 *   criterion: the adult listens, as in brief 4.5.
 * - "therapist-only": the item has a nasal sound; an oral criterion would reward the wrong direction
 *   (references/evidence-th.md, Prathanee 2003), so only a value the therapist sets is used.
 */
export type Criterion = "oral-nasalance" | "nasal-airflow" | "therapist-only";

export interface WordThreshold {
  itemId: string;
  criterion: Criterion;
  /** Oral share at least (%), same unit as Plan.oralThreshold; null = no automatic criterion. */
  oralAtLeast: number | null;
  /** = 100 − oralAtLeast; null = no automatic criterion. */
  maxNasalance: number | null;
  /** Default vowel offset applied (nasalance points). */
  offset: number;
  source: "default" | "therapist";
}

export interface ThresholdSettings {
  /** The plan's oral threshold for an open-vowel word (default: DEFAULT_PLAN.oralThreshold). */
  baseOralThreshold?: number;
  /** Therapist's own vowel offsets (merged over the defaults). */
  offsets?: Partial<Record<VowelClass, number>>;
  /** Therapist's per-item value (oral share at least %), by item id. Always wins. */
  overrides?: Readonly<Record<string, number>>;
}

/** The fields of a bank item this module needs (kept structural to avoid a dependency cycle with wordBank.ts). */
export interface ThresholdItem {
  id: string;
  nasal: boolean;
  label: WordLabel;
}

/** Clamps to the plan's oral-threshold limits (PLAN_LIMITS.oralThreshold) and rounds to a whole percent. */
export function clampOral(v: number): number {
  const { min, max } = PLAN_LIMITS.oralThreshold;
  return Math.min(max, Math.max(min, Math.round(v)));
}

/** The pass threshold of one item for one child. Pure: same inputs → same result. */
export function thresholdFor(item: ThresholdItem, settings: ThresholdSettings = {}): WordThreshold {
  const offsets: VowelOffsets = { ...DEFAULT_VOWEL_OFFSETS, ...settings.offsets };
  const offset = wordOffset(item.label, offsets);
  const override = settings.overrides?.[item.id];
  if (override !== undefined && Number.isFinite(override)) {
    const oralAtLeast = clampOral(override);
    return { itemId: item.id, criterion: "oral-nasalance", oralAtLeast, maxNasalance: 100 - oralAtLeast, offset, source: "therapist" };
  }
  const none = { oralAtLeast: null, maxNasalance: null, offset, source: "default" as const };
  if (item.nasal) return { itemId: item.id, criterion: "therapist-only", ...none };
  if (item.label.syllables.every((s) => s.vowelClass === "none")) return { itemId: item.id, criterion: "nasal-airflow", ...none };
  const base = settings.baseOralThreshold ?? DEFAULT_PLAN.oralThreshold;
  const oralAtLeast = clampOral(base - offset);
  return { itemId: item.id, criterion: "oral-nasalance", oralAtLeast, maxNasalance: 100 - oralAtLeast, offset, source: "default" };
}
