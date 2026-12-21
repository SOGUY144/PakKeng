import { easierItem } from "../curriculum/ladder";
import type { ExampleChoice, LessonItemRef, WordThreshold } from "../flow/types";
import { AI_VOICE_WARNING } from "../flow/copy";
import type { ThresholdSettings } from "../words/thresholds";
import { getItem, thresholdForId } from "../words/wordBank";

/**
 * Adapters from the word bank (#7) to what the lesson flow (#6) reads.
 * An item without an automatic criterion (a nasal sound, a single sound judged on airflow the web cannot read yet)
 * gets no nasalance bound: the adult's button decides, never "lower nasality wins".
 */
export function flowThreshold(itemId: string, settings: ThresholdSettings = {}): WordThreshold | null {
  const t = thresholdForId(itemId, settings);
  if (!t) return null;
  return { maxNasalance: t.maxNasalance ?? 100 };
}

export function lessonItemRef(itemId: string, settings: ThresholdSettings = {}): LessonItemRef | undefined {
  const w = getItem(itemId);
  const threshold = flowThreshold(itemId, settings);
  if (!w || !threshold) return undefined;
  return { id: w.id, word: w.text, resonance: w.nasal ? "nasal" : "oral", threshold };
}

/** One rung back on the same target sound, or null at the first rung (the flow then tells the therapist). */
export function easierItemId(itemId: string): string | null {
  return easierItem(itemId)?.id ?? null;
}

/**
 * The example the buddy plays. No clinic or approved recordings exist yet, so it is the device's Thai voice,
 * flagged for the adult every time (voices.ts takes over once recordings are registered).
 */
export function deviceVoiceExample(word: string): ExampleChoice {
  return { kind: "tts", word, audioRef: null, entryId: null, aiWarning: AI_VOICE_WARNING };
}

/**
 * Decision 16: the lesson opens on ปู (an oral word that has its own picture). The therapist's plan replaces this list
 * once the plan screen can pick words; until then the run follows the ป ladder from syllables to words.
 */
export const DEFAULT_LESSON_ITEMS: readonly string[] = ["p-syl-uu", "p-syl-aa", "p-syl-ii", "p-word-fish", "p-word-duck", "p-word-mouth"];
