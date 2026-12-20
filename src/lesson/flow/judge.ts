/**
 * Judging one attempt (brief 4.4.3): a PASS needs BOTH
 *   1. the word said like the example — the parent's "เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง" (no speech recognition anywhere), and
 *   2. the values inside the therapist's threshold for that word.
 * Before either: the signal must be usable (loud enough, not clipped, nasalance computed). An unusable attempt is not
 * judged and not counted (DECISIONS.md: quiet, clipped and lost signals never count), the child only gets a gentle cue.
 * No rating = "values-only": recorded for the therapist, never a full pass.
 */
import { normalizeThai, sameTarget } from "./targets";
import type { HintReason, LessonItemRef, ParentRating, UtteranceValues, WordThreshold } from "./types";

/**
 * Which hint the child sees first when several apply (prototype default — the therapist may reorder):
 * signal problems (nothing else can be judged) → not like the example (articulation is the hardest problem, brief 4.5)
 * → nasal air leak → nasal resonance.
 */
export const HINT_PRIORITY: readonly HintReason[] = [
  "tooQuiet",
  "tooLoud",
  "noSignal",
  "parentNotLike",
  "nasalAirLeak",
  "nasalResonanceHigh",
  "nasalResonanceLow",
];

const byPriority = (a: HintReason, b: HintReason) => HINT_PRIORITY.indexOf(a) - HINT_PRIORITY.indexOf(b);

export interface ValuesJudgement {
  /** Loud enough, not clipped, nasalance computed. false = the attempt is not judged at all. */
  usable: boolean;
  /** Usable and inside every bound of the threshold. */
  ok: boolean;
  reasons: HintReason[];
  /** The threshold has an airflow bound and the device sent an airflow value. */
  airflowChecked: boolean;
}

/** Why the signal of an attempt cannot be used, or null when it can. */
export function unusableReason(values: UtteranceValues): HintReason | null {
  // A quiet attempt is not judged on nasalance: whispering lowers nasal emission and must not become the way to pass.
  if (!values.loudEnough) return "tooQuiet";
  if (values.clipped) return "tooLoud";
  if (values.nasalance === null || !Number.isFinite(values.nasalance)) return "noSignal";
  return null;
}

export function judgeValues(values: UtteranceValues, threshold: WordThreshold): ValuesJudgement {
  const bad = unusableReason(values);
  if (bad) return { usable: false, ok: false, reasons: [bad], airflowChecked: false };
  const n = values.nasalance as number;
  const reasons: HintReason[] = [];
  if (n > threshold.maxNasalance) reasons.push("nasalResonanceHigh");
  if (threshold.minNasalance !== undefined && n < threshold.minNasalance) reasons.push("nasalResonanceLow");
  const a = values.airflow;
  // No sensor (undefined) or no bound = not checked; a missing sensor never fails the child.
  const airflowChecked = threshold.maxAirflow !== undefined && a !== undefined && Number.isFinite(a);
  if (airflowChecked && (a as number) > (threshold.maxAirflow as number)) reasons.push("nasalAirLeak");
  reasons.sort(byPriority);
  return { usable: true, ok: reasons.length === 0, reasons, airflowChecked };
}

/** The parent's evidence about the word. */
export interface WordEvidence {
  rating: ParentRating | null;
  /** Optional "น้องพูดว่า…" choice next to the buttons (see judgeWord). */
  heardAs?: string | null;
}

export interface WordJudgement {
  /** true = like the example, false = not like it, null = nobody rated it. */
  wordLike: boolean | null;
  /** The child said a cluster-less form (ปา for ปลา) and it was accepted as the same target. */
  clusterDropped: boolean;
}

/**
 * Word-likeness from the parent's button. `heardAs` can only refine it, never replace it:
 * - no button (null) → null, whatever heardAs says: a pass always needs the parent's rating.
 * - "ไม่เหมือนตัวอย่าง" + heardAs = a cluster-less form of the target (ปา for ปลา) → like: the only difference was the
 *   dropped ล/ร, which is never a failure. Any other heardAs (including the full word itself) keeps not-like.
 * - "เหมือนตัวอย่าง" → like, unless heardAs names a different word (e.g. อา for ปา: a sound made in the throat).
 */
export function judgeWord(item: Pick<LessonItemRef, "word" | "clusterFreeForms">, evidence: WordEvidence): WordJudgement {
  if (evidence.rating === null) return { wordLike: null, clusterDropped: false };
  const heard = evidence.heardAs ? normalizeThai(evidence.heardAs) : "";
  const given = heard.length > 0;
  const same = given && sameTarget(item.word, heard, item.clusterFreeForms);
  const dropped = same && heard !== normalizeThai(item.word);
  if (evidence.rating === "like") return given && !same ? { wordLike: false, clusterDropped: false } : { wordLike: true, clusterDropped: dropped };
  return dropped ? { wordLike: true, clusterDropped: true } : { wordLike: false, clusterDropped: false };
}

export interface Judgement {
  outcome: "pass" | "valuesOnly" | "notYet" | "unusable";
  valuesOk: boolean;
  wordLike: boolean | null;
  clusterDropped: boolean;
  airflowChecked: boolean;
  /** Every reason found, in HINT_PRIORITY order; empty on pass and values-only. */
  reasons: HintReason[];
}

export function judgeAttempt(item: LessonItemRef, values: UtteranceValues, evidence: WordEvidence): Judgement {
  const v = judgeValues(values, item.threshold);
  const w = judgeWord(item, evidence);
  const base = { valuesOk: v.ok, wordLike: w.wordLike, clusterDropped: w.clusterDropped, airflowChecked: v.airflowChecked };
  if (!v.usable) return { ...base, outcome: "unusable", reasons: v.reasons };
  if (v.ok && w.wordLike === true) return { ...base, outcome: "pass", reasons: [] };
  if (v.ok && w.wordLike === null) return { ...base, outcome: "valuesOnly", reasons: [] };
  const reasons = [...v.reasons];
  if (w.wordLike === false) reasons.push("parentNotLike");
  reasons.sort(byPriority);
  return { ...base, outcome: "notYet", reasons };
}
