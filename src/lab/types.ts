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

/** Pass/fail criteria. Prototype defaults, to be reviewed with the team. */
export interface Criteria {
  /** Nasal-sentence mean minus oral-sentence mean, in nasalance points, required in every fitting. */
  minSeparation: number;
  /** Largest allowed fitting-to-fitting SD of each sentence type's mean. */
  maxSd: number;
  /** A take needs at least this many speech frames to count. */
  minSpeechFrames: number;
}

export interface LabConfig {
  /** How many times the device is taken off and put back on (2–10). */
  fittings: number;
  /** Oral sentences per fitting, and as many nasal ones (1–MAX_PER_TYPE). */
  perType: number;
  criteria: Criteria;
}

export interface Cursor {
  fitting: number;
  step: number;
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
}
