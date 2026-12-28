import type { SentenceType } from "./sentences";

/** Where a take's numbers came from: the labelled simulated demo, or a real device. */
export type SourceKind = "demo" | "device";

/**
 * One sample exactly as the active source delivered it during a take.
 * Protocol v2 fields are optional: absent today, recorded as soon as the device sends them.
 */
export interface RawRow {
  /** ms since the take started (browser receipt time). */
  t: number;
  /** null when the packet carried no usable number. */
  nasalPercent: number | null;
  speechDetected: boolean;
  /** dBFS; -Infinity = digital silence on that channel (dead mic). */
  nasalDb?: number;
  oralDb?: number;
  clip?: boolean;
  nasalRms?: number;
  oralRms?: number;
  airflow?: number;
  seq?: number;
  deviceId?: string;
  fw?: string;
  deviceMs?: number;
}

export interface LabTake {
  id: string;
  /** 1-based fitting (device put on) number. */
  fitting: number;
  /** 1-based position inside the fitting (oral and nasal sentences alternate). */
  step: number;
  sentenceId: string;
  sentenceType: SentenceType;
  /** 1 for the first recording of this step, 2 after one redo, … */
  attempt: number;
  startedAt: string;
  durationMs: number;
  source: SourceKind;
  deviceId: string | null;
  fw: string | null;
  /** A later attempt of the same step replaced this one: kept for the CSV, left out of the summary. */
  superseded: boolean;
  /** Packets missing by sequence number; null when the device sends no `seq`. */
  missedPackets: number | null;
  rows: RawRow[];
}

/** What the run is judged by. null = nobody has set it: the software never fills in a number of its own. */
export interface Criteria {
  /** Nasal-sentence mean minus oral-sentence mean, in nasalance points, required in every fitting. */
  minSeparation: number | null;
  /** Largest allowed difference (highest − lowest) between the fittings' means, for each sentence type. */
  maxRange: number | null;
  /** Older 3 × 3 runs judged repeatability by the SD between fittings instead. New runs leave this null. */
  maxSd: number | null;
  /** A take needs at least this many speech frames to count; null = any speech at all. */
  minSpeechFrames: number | null;
}

export interface LabConfig {
  /** How many times the device is taken off and put back on (2–10). */
  fittings: number;
  /** Takes of each sentence type per fitting (1–MAX_PER_TYPE). */
  perType: number;
  /**
   * Order of the takes in one fitting. "blocks": one oral sentence read perType times, then one nasal sentence.
   * Absent = a run saved by the first version: perType different sentences of each type, alternating.
   * Takes point at their step by number, so a saved run must keep the order it was recorded in.
   */
  plan?: "blocks";
  /** Sentence ids of a "blocks" run. */
  sentences?: Record<SentenceType, string>;
  criteria: Criteria;
}

export interface Cursor {
  fitting: number;
  step: number;
}

/** What was tested. A change of any of these (or of the baffle) needs a new run. null = the device did not say. */
export interface LabTarget {
  source: SourceKind;
  deviceId: string | null;
  fw: string | null;
}

export interface LabSession {
  version: 1;
  id: string;
  createdAt: string;
  /** A code, never a name. */
  testerCode: string;
  config: LabConfig;
  takes: LabTake[];
  /** The step on screen; null once every step has been visited (summary). */
  cursor: Cursor | null;
  /** Highest fitting the tester has confirmed putting the device on for (0 = not yet). */
  fitted: number;
  /** Baffle version typed by the tester; null = not stated. */
  baffle?: string | null;
  /** Locked by the first take. */
  target?: LabTarget | null;
  /** A fitting being done again: the device has to come off and go back on before recording. */
  refit?: number | null;
}
