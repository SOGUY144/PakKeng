/**
 * Shared types of the per-word lesson flow (brief 4.4 + 4.5).
 *
 * The flow consumes other slices only through these small interfaces:
 * - #2 signal math  → UtteranceValues (one utterance, already summarised: nasalance, levels, loudness gate, airflow)
 * - #7 word bank    → LessonItemRef (word, resonance, per-word threshold) + easierItem(itemId)
 * - #8 storage      → AttemptSink / AlertSink (write-only, the flow never reads storage back)
 * - #5 3D character → reads WordFlowState.phase / .hint / .example (no callback into the flow except events)
 * Times inside the flow are epoch milliseconds from an injected clock; emitted records and alerts carry ISO strings.
 */

/** The parent's answer after the child speaks. Buttons read "เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง" (never ถูก/ผิด). */
export type ParentRating = "like" | "notLike";

export type Resonance = "oral" | "nasal";

/**
 * Per-word threshold the therapist set for this child (the word bank supplies a default, the therapist's plan overrides).
 * Nasalance in percent (nasal ÷ (nasal + oral) × 100 over the voiced part of the utterance). Bounds are inclusive.
 */
export interface WordThreshold {
  /** Highest nasalance that still counts. Oral words: the main criterion. Words with nasal sounds: set it to 100. */
  maxNasalance: number;
  /** Lowest nasalance that still counts. Only for words that should carry nasal resonance; absent = no lower bound. */
  minNasalance?: number;
  /** Highest nasal-airflow metric (unit = #2's metric) that still counts. Ignored when the device has no airflow sensor. */
  maxAirflow?: number;
}

/** What the flow needs to know about one lesson item. #7 provides an adapter from its word bank. */
export interface LessonItemRef {
  id: string;
  /** The target as written, e.g. "ปลา". */
  word: string;
  /** Which way the model's airflow picture points (mouth only, or mouth + nose). */
  resonance: Resonance;
  threshold: WordThreshold;
  /**
   * Cluster-less spoken forms the therapist accepts as the same target (e.g. ["ปา"] for "ปลา").
   * Absent = the built-in ล/ร heuristic of targets.ts decides. [] = no other form is accepted.
   */
  clusterFreeForms?: readonly string[];
}

/** One utterance as summarised by the signal math (#2), over the voiced part only. */
export interface UtteranceValues {
  /** Mean nasalance % over voiced frames; null = nothing usable (no frame passed the gate). */
  nasalance: number | null;
  /** Channel levels in dBFS over the voiced part; null = the device did not send them. */
  levels: { oralDb: number | null; nasalDb: number | null };
  /** #2's loudness gate: loud enough to count as speech. A quiet attempt is never judged on its nasalance. */
  loudEnough: boolean;
  /** #2's clip check: the signal overloaded (shouting, mic too close). Absent = not clipped. */
  clipped?: boolean;
  /** #2's nasal-airflow metric over the pressure-consonant part. Leave undefined when the device has no airflow sensor. */
  airflow?: number;
}

/** Where the example voice comes from, best first. "tts" is always flagged with AI_VOICE_WARNING. */
export type ExampleKind = "childClinic" | "approvedHuman" | "tts";

/** The example the character plays for a word. */
export interface ExampleChoice {
  kind: ExampleKind;
  word: string;
  /** Recording to play; null = speak `word` with the device's Thai TTS voice. */
  audioRef: string | null;
  /** Registry entry that was chosen; null for TTS. */
  entryId: string | null;
  /** Shown to the adult whenever the example is synthetic; null for human recordings. */
  aiWarning: string | null;
}

/**
 * Why an attempt did not pass, shown to the child as a gentle cue.
 * tooQuiet / tooLoud / noSignal = the signal was not usable: the attempt is not judged and not counted (DECISIONS.md:
 * quiet, clipped and lost signals never count). The others are the brief's "which part" hints.
 */
export type HintReason =
  | "tooQuiet"
  | "tooLoud"
  | "noSignal"
  | "parentNotLike"
  | "nasalAirLeak"
  | "nasalResonanceHigh"
  | "nasalResonanceLow";

/** Where the values came from (DECISIONS.md: demo and device data are kept apart). */
export type DataSource = "device" | "mock";

/**
 * One attempt as emitted to storage (#8). Every captured attempt is recorded: passed or not, rated or not, usable or not.
 * No raw audio here: audioRef points at a private clip that the device uploaded (null until hardware sends audio).
 */
export interface AttemptRecord {
  /** Deterministic: childId|itemId|startedAt ms|attemptNo. */
  id: string;
  childId: string;
  deviceId: string;
  /** mock = simulated signal (demo mode): never mixed with device data in streaks, alerts or weekly clips. */
  source: DataSource;
  itemId: string;
  word: string;
  /** 1-based count of judged attempts on this item in this flow. */
  attemptNo: number;
  /** Device packet sequence numbers covering the utterance; null when unknown (mock source, older firmware). */
  seq: { first: number; last: number } | null;
  nasalance: number | null;
  levels: { oralDb: number | null; nasalDb: number | null };
  loudEnough: boolean;
  /** Present only when the device has an airflow sensor. */
  airflow?: number;
  /** Snapshot of the threshold used for this judgement (thresholds change; the record must not). */
  threshold: WordThreshold;
  /** The parent's button; null = not rated (the attempt is values-only and can never be a full pass). */
  rating: ParentRating | null;
  /** Optional "what the child said" choice (e.g. "ปา" for "ปลา"); null when not given. */
  heardAs: string | null;
  pass: {
    /** Values inside the therapist's threshold (and loud enough). */
    values: boolean;
    /** Word said like the example; null = nobody rated it. */
    word: boolean | null;
    /** Both of the above: the only thing that counts as a pass. */
    full: boolean;
    /** Values fine but not rated: recorded for the therapist, not a pass. */
    valuesOnly: boolean;
    /** The child said the cluster-less form (ปา for ปลา) and it was accepted. */
    clusterDropped: boolean;
    /** The threshold has an airflow bound and the device sent an airflow value. */
    airflowChecked: boolean;
  };
  /**
   * pass = word like the example AND values inside the threshold · valuesOnly = values fine, nobody rated the word ·
   * notYet = counted as not passed · unusable = signal too quiet / clipped / lost: not judged, not counted.
   */
  outcome: "pass" | "valuesOnly" | "notYet" | "unusable";
  /** All reasons found (priority order); empty on pass and values-only. */
  reasons: HintReason[];
  cueShown: {
    /** The live airflow picture was on screen during the child's turn (cue-fading schedule, brief 4.7). */
    liveVisual: boolean;
    /** The hint shown after this attempt; null on pass/values-only or when a step-back replaced the hint. */
    hint: HintReason | null;
  };
  /** This attempt was the one that triggered a step-back to an easier item. */
  stepBack: boolean;
  /**
   * Not-passed-in-a-row count on this item right after this attempt (0 after a pass, a step-back, or the reset that
   * follows an alert when there is no easier item). The next session continues from the latest record's value.
   */
  streakAfter: number;
  /**
   * How the attempt's turn ended: judged normally, or closed without a rating because the word was skipped or the
   * child spoke again before the parent answered. Attempts closed without a rating never count toward the streak.
   */
  closedBy: "judged" | "skip" | "newAttempt";
  /** Which kind of example voice the child heard for this item (AI or human). */
  exampleKind: ExampleKind | null;
  startedAt: string;
  endedAt: string;
  /** When the parent answered; null when not rated. */
  ratedAt: string | null;
  /** Private clip reference; null when no audio was captured. */
  audioRef: string | null;
}

/** Sent to the therapist's dashboard (#8 stores it). */
export interface ClinicianAlert {
  kind: "stepBack";
  childId: string;
  /** Alerts from mock (demo) sessions are labelled so the dashboard can keep them apart. */
  source: DataSource;
  itemId: string;
  /** Easier item the child was moved to; null when the word bank has none (the child keeps trying this item). */
  toItemId: string | null;
  reason: "notPassedInARow";
  /** How many not-passed attempts in a row triggered it. */
  streak: number;
  at: string;
}

/** Storage (#8) for attempt records. May be async; the flow never waits on it and never stops because of it. */
export interface AttemptSink {
  write(record: AttemptRecord): void | Promise<void>;
}

/** Storage (#8) for clinician alerts. */
export interface AlertSink {
  alert(alert: ClinicianAlert): void | Promise<void>;
}
