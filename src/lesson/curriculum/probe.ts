/**
 * Weekly probe (brief 4.7: "ทุกสัปดาห์มีรอบทดสอบด้วยคำที่ไม่ได้ฝึกและไม่มีภาพช่วย"): untrained words, no visual
 * cues. Its result is meant to be the headline number on the therapist's dashboard (dashboard = agent #8's slice).
 *
 * Why untrained words: getting better only on practised words is a different outcome from carrying the skill to new
 * words (references/evidence-th.md — Cler et al. 2017 found change mostly on trained words).
 */
import { WORD_BANK, TARGETS, type Rung, type TargetConsonant, type WordItem } from "../words/wordBank";
import { containsRun, itemKeys } from "./ladder";

/** How a probe runs. Constant on purpose: a probe with cues would not measure the same thing week to week. */
export const PROBE_RULES = {
  cueMode: "none",
  /** No live picture of the signal. */
  liveFeedback: false,
  /** No summary picture either. */
  summary: false,
  animationBetweenAttempts: false,
  /** The picture of the word (the naming prompt) stays — it tells the child WHICH word, it is not a cue on HOW. */
  showWordPicture: true,
  /** Probe attempts are measurement, not practice: they do not make a word "practised". */
  countsAsPractice: false,
} as const;

export interface ProbeOptions {
  /** Ids of every item the child has practised (from storage). Unknown ids are ignored. */
  practisedItemIds: readonly string[];
  /** The child's targets (default: all). */
  targets?: readonly TargetConsonant[];
  /** How many items (default 6). */
  size?: number;
  /** Which rungs to draw from (default [3] = words). */
  rungs?: readonly Rung[];
  bank?: readonly WordItem[];
}

export interface WeeklyProbe {
  items: WordItem[];
  /** How many fewer than `size` were available (0 = full). The therapist may need to add words. */
  shortBy: number;
  rules: typeof PROBE_RULES;
}

/**
 * An item is untrained when neither it nor a longer item containing it was practised. Comparison is on the sounds
 * (tone ignored), so ป้า counts as practised when ปา was. Practising a building block (the syllable ตา) does NOT make
 * a longer word (ตุ๊กตา) trained.
 */
export function isUntrained(candidate: WordItem, practised: readonly WordItem[]): boolean {
  const keys = itemKeys(candidate);
  return !practised.some((p) => containsRun(itemKeys(p), keys));
}

/**
 * Deterministic pick: oral untrained items of the chosen rungs, round-robin over the targets, each target in bank
 * order. Same practised list → same probe, so week-to-week numbers compare like with like.
 */
export function weeklyProbe(opts: ProbeOptions): WeeklyProbe {
  const bank = opts.bank ?? WORD_BANK;
  const size = Math.max(0, Math.floor(opts.size ?? 6));
  const rungs = opts.rungs ?? [3];
  const targets = opts.targets ?? TARGETS;
  const wanted = new Set(opts.practisedItemIds);
  const practised = bank.filter((w) => wanted.has(w.id));

  const pools = targets.map((t) =>
    bank.filter((w) => w.target === t && rungs.includes(w.rung) && !w.nasal && isUntrained(w, practised)),
  );
  const items: WordItem[] = [];
  for (let round = 0; items.length < size && pools.some((p) => p.length > round); round++) {
    for (const pool of pools) {
      if (items.length >= size) break;
      if (pool[round]) items.push(pool[round]);
    }
  }
  return { items, shortBy: size - items.length, rules: PROBE_RULES };
}
