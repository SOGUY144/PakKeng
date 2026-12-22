import type { ChildMessageKey } from "./messages";
import { airflowOf, channelLevels, rmsPair, type CalcSample, type LevelKind } from "./sample";
import { madSd, mean, median, percentile, sampleSd, typicalStepMs } from "./stats";

/**
 * Noise baseline (brief 4.2): a 2–3 s quiet window before play → each channel's noise floor, the airflow rest level,
 * and a validity verdict with reason codes. Every number is a prototype default — validate with team adults and a
 * Nasometer before trusting it (docs/SIGNAL_MATH.md lists the reason for each).
 */
export const BASELINE_DEFAULTS = {
  /** Length of the quiet window the collector waits for. Brief: 2–3 s. */
  durationMs: 3000,
  /** Shorter than this is not a baseline (too-short). */
  minDurationMs: 2000,
  /** Brief 4.1: at least 20 packets per second. */
  minRateHz: 20,
  /** A hole longer than this (same as the processor's stale limit) = the link stuttered. */
  maxGapMs: 300,
  /** Wide-band level at or below this = no signal (same line as QUALITY_DEFAULTS.deadDb). Band: only digital zero. */
  deadDb: -96,
  /** A channel dead in more than this share of windows is dead. */
  maxDeadFraction: 0.5,
  /**
   * Room too loud when the louder channel's floor is above this (dBFS). Wide −55 ≈ 65 dB SPL at the mic for an
   * INMP441 (−26 dBFS at 94 dB SPL): speech then needs ≥ −43 dBFS to clear a 12 dB margin, about the existing
   * quietDb (−45). Band −65: a 300 Hz band holds roughly 10 dB less room noise than the wide band.
   */
  maxRoomDb: { wide: -55, band: -65 } as Record<LevelKind, number>,
  /** A window this far above the provisional (median) floor on either channel = a voice or a bang. */
  spokeMarginDb: 10,
  /** More loud windows than this share (0.15 × 3 s ≈ 450 ms) = someone spoke → retry. A cough or click is fine. */
  maxSpokeFraction: 0.15,
  /** Also count the firmware's speechDetected as "someone spoke". */
  useFirmwareSpeech: true,
  /**
   * A loud window whose louder-channel level spreads more than this (p90 − p10, dB) is not a steady room but
   * someone talking for most of it (the median is then the voice): spoke-during-window, not room-too-loud.
   * Fans and traffic hum spread only a few dB.
   */
  maxSteadySpreadDb: 10,
};

export type BaselineConfig = typeof BASELINE_DEFAULTS;

/** Blocking problems, in the order they are reported (the first one picks the child message). */
export type BaselineProblem =
  | "too-few-samples"
  | "too-short"
  | "nasal-dead"
  | "oral-dead"
  | "spoke-during-window"
  | "room-too-loud";

/** Non-blocking facts the caller should know about. */
export type BaselineNote = "no-level-data" | "no-band-level" | "no-airflow";

export interface ChannelFloor {
  /** Median level of the quiet windows, dBFS. null when the channel is dead or its level is unknown. */
  db: number | null;
  /** 90th percentile of the same windows (how far ordinary noise reaches). */
  p90Db: number | null;
  dead: boolean;
}

export interface LevelFloor {
  nasal: ChannelFloor;
  oral: ChannelFloor;
}

/** Airflow while resting (quiet breathing included). Thresholds should use median ± robustSd. */
export interface AirflowRest {
  mean: number;
  sd: number;
  median: number;
  robustSd: number;
  samples: number;
}

export interface BaselineResult {
  ok: boolean;
  problems: BaselineProblem[];
  /** Child-facing message for problems[0] (text in CHILD_TEXT), null when ok. */
  messageKey: ChildMessageKey | null;
  /** Running the quiet window again right away may help (someone spoke, window too short). */
  retry: boolean;
  notes: BaselineNote[];
  /** Floors per level kind; null when the device does not send that kind. */
  band: LevelFloor | null;
  wide: LevelFloor | null;
  /** Median band RMS of the quiet windows (linear), for optional noise subtraction in utterance.ts. */
  bandRms: { nasal: number | null; oral: number | null } | null;
  /** undefined when the device sends no airflow — never a made-up 0. */
  airflow: AirflowRest | undefined;
  frames: number;
  quietFrames: number;
  durationMs: number;
  rateHz: number;
  maxGapMs: number;
  /** Share of windows that were loud (voice, bang) or flagged as speech by the firmware. */
  loudFraction: number;
  /** p90 − p10 of the louder channel's level over the window, dB (how steady the room was); null without levels. */
  spreadDb: number | null;
  startT: number;
  endT: number;
}

const MESSAGE: Record<BaselineProblem, ChildMessageKey> = {
  "too-few-samples": "baseline.connection",
  "too-short": "baseline.tooShort",
  "nasal-dead": "baseline.channel",
  "oral-dead": "baseline.channel",
  "spoke-during-window": "baseline.spoke",
  "room-too-loud": "baseline.roomTooLoud",
};

const RETRYABLE: ReadonlySet<BaselineProblem> = new Set(["too-short", "spoke-during-window"]);
const KINDS: readonly LevelKind[] = ["band", "wide"];

function isDead(level: number, kind: LevelKind, deadDb: number): boolean {
  if (!Number.isFinite(level)) return true;
  return kind === "wide" && level <= deadDb;
}

function channelFloor(levels: number[], kind: LevelKind, cfg: BaselineConfig, deadShare: number): ChannelFloor {
  const live = levels.filter((v) => !isDead(v, kind, cfg.deadDb));
  if (deadShare > cfg.maxDeadFraction) return { db: null, p90Db: null, dead: true };
  // no quiet window at all (talking from start to end): the floor is unknown, but the mic is alive
  if (live.length === 0) return { db: null, p90Db: null, dead: false };
  return { db: median(live), p90Db: percentile(live, 90), dead: false };
}

/**
 * Baseline from the samples of one quiet window. `window` defaults to the first sample's time up to one step past
 * the last; pass the collector's real start/end so a late first packet or an early stop is noticed.
 */
export function computeBaseline(
  samples: readonly CalcSample[],
  window?: { startT: number; endT: number },
  config: Partial<BaselineConfig> = {},
): BaselineResult {
  const cfg: BaselineConfig = { ...BASELINE_DEFAULTS, ...config };
  const inWin = window ? samples.filter((s) => s.t >= window.startT && s.t < window.endT) : [...samples];
  const times = inWin.map((s) => s.t);
  const step = typicalStepMs(times, 25);
  const startT = window?.startT ?? (inWin.length > 0 ? inWin[0].t : 0);
  const endT = window?.endT ?? (inWin.length > 0 ? inWin[inWin.length - 1].t + step : startT);
  const durationMs = Math.max(0, endT - startT);
  const frames = inWin.length;
  const rateHz = durationMs > 0 ? frames / (durationMs / 1000) : 0;

  let maxGapMs = frames === 0 ? durationMs : Math.max(inWin[0].t - startT, endT - inWin[frames - 1].t);
  for (let i = 1; i < frames; i++) maxGapMs = Math.max(maxGapMs, inWin[i].t - inWin[i - 1].t);

  const problems: BaselineProblem[] = [];
  const notes: BaselineNote[] = [];
  if (frames === 0 || rateHz < cfg.minRateHz || maxGapMs > cfg.maxGapMs) problems.push("too-few-samples");
  if (frames > 0 && durationMs < cfg.minDurationMs) problems.push("too-short");

  // Which level kinds does this device send? (more than half of the windows carry the pair)
  const levelsByKind = new Map<LevelKind, { nasal: number; oral: number }[]>();
  for (const kind of KINDS) {
    const pairs = inWin.map((s) => channelLevels(s, kind)).filter((p) => p !== null);
    if (frames > 0 && pairs.length > frames / 2) levelsByKind.set(kind, pairs);
  }
  if (levelsByKind.size === 0) notes.push("no-level-data");
  else if (!levelsByKind.has("band")) notes.push("no-band-level");

  // Loud windows: the firmware says speech, or either channel is far above its provisional (median) floor.
  const primary: LevelKind | null = levelsByKind.has("band") ? "band" : levelsByKind.has("wide") ? "wide" : null;
  const provisional = { nasal: Number.NaN, oral: Number.NaN };
  if (primary) {
    const pairs = levelsByKind.get(primary)!;
    for (const ch of ["nasal", "oral"] as const) {
      const live = pairs.map((p) => p[ch]).filter((v) => !isDead(v, primary, cfg.deadDb));
      provisional[ch] = live.length > 0 ? median(live) : Number.NaN;
    }
  }
  const loud = inWin.map((s) => {
    if (cfg.useFirmwareSpeech && s.speechDetected) return true;
    if (!primary) return false;
    const lv = channelLevels(s, primary);
    if (!lv) return false;
    return (["nasal", "oral"] as const).some(
      (ch) => Number.isFinite(provisional[ch]) && Number.isFinite(lv[ch]) && lv[ch] - provisional[ch] >= cfg.spokeMarginDb,
    );
  });
  const loudCount = loud.filter(Boolean).length;
  const loudFraction = frames > 0 ? loudCount / frames : 0;
  const quiet = inWin.filter((_, i) => !loud[i]);

  // Floors from the quiet windows only; dead share from all windows (a dead mic is dead whether or not anyone spoke).
  const floors: Partial<Record<LevelKind, LevelFloor>> = {};
  for (const [kind, pairs] of levelsByKind) {
    const quietPairs = quiet.map((s) => channelLevels(s, kind)).filter((p) => p !== null);
    const floorOf = (ch: "nasal" | "oral") =>
      channelFloor(
        quietPairs.map((p) => p[ch]),
        kind,
        cfg,
        pairs.filter((p) => isDead(p[ch], kind, cfg.deadDb)).length / pairs.length,
      );
    floors[kind] = { nasal: floorOf("nasal"), oral: floorOf("oral") };
  }
  const deadIn = (ch: "nasal" | "oral") => Object.values(floors).some((f) => f[ch].dead);
  if (frames > 0 && deadIn("nasal")) problems.push("nasal-dead");
  if (frames > 0 && deadIn("oral")) problems.push("oral-dead");
  if (frames > 0 && loudFraction > cfg.maxSpokeFraction) problems.push("spoke-during-window");
  const tooLoud = KINDS.some((kind) => {
    const f = floors[kind];
    if (!f) return false;
    return [f.nasal.db, f.oral.db].some((db) => db !== null && db > cfg.maxRoomDb[kind]);
  });
  let spreadDb: number | null = null;
  if (primary) {
    const louder = levelsByKind
      .get(primary)!
      .map((p) => Math.max(p.nasal, p.oral))
      .filter((v) => Number.isFinite(v));
    if (louder.length > 0) spreadDb = percentile(louder, 90) - percentile(louder, 10);
  }
  if (tooLoud) {
    const unsteady = spreadDb !== null && spreadDb > cfg.maxSteadySpreadDb;
    if (!unsteady) problems.push("room-too-loud");
    else if (!problems.includes("spoke-during-window")) problems.push("spoke-during-window");
  }

  let bandRms: BaselineResult["bandRms"] = null;
  if (floors.band) {
    const rms = quiet.map(rmsPair).filter((p) => p !== null);
    const med = (ch: "nasal" | "oral") => {
      const live = rms.map((p) => p[ch]).filter((v) => v > 0);
      return floors.band![ch].dead || live.length === 0 ? null : median(live);
    };
    bandRms = { nasal: med("nasal"), oral: med("oral") };
  }

  // Airflow at rest, from the quiet windows (talking moves air on purpose).
  const flows = quiet.map(airflowOf).filter((v) => v !== null);
  let airflow: AirflowRest | undefined;
  if (flows.length >= 3) {
    airflow = { mean: mean(flows), sd: sampleSd(flows), median: median(flows), robustSd: madSd(flows), samples: flows.length };
  } else if (inWin.every((s) => airflowOf(s) === null)) {
    notes.push("no-airflow");
  }

  return {
    ok: problems.length === 0,
    problems,
    messageKey: problems.length > 0 ? MESSAGE[problems[0]] : null,
    retry: problems.length > 0 && RETRYABLE.has(problems[0]),
    notes,
    band: floors.band ?? null,
    wide: floors.wide ?? null,
    bandRms,
    airflow,
    frames,
    quietFrames: quiet.length,
    durationMs,
    rateHz,
    maxGapMs,
    loudFraction,
    spreadDb,
    startT,
    endT,
  };
}

/** The per-channel floor of one level kind (dBFS), or null when the baseline does not have that kind. */
export function floorsFor(b: BaselineResult | null | undefined, kind: LevelKind): { nasal: number | null; oral: number | null } | null {
  const f = b?.[kind];
  return f ? { nasal: f.nasal.db, oral: f.oral.db } : null;
}

/**
 * Collects the quiet window in real time: start(now), push every sample, check isDone(now), then finish(now).
 * Samples before start or after the window are ignored. Time always comes from the caller.
 */
export class BaselineCollector {
  private readonly cfg: Partial<BaselineConfig>;
  private readonly durationMs: number;
  private startT: number | null = null;
  private buf: CalcSample[] = [];

  constructor(config: Partial<BaselineConfig> = {}) {
    this.cfg = config;
    this.durationMs = config.durationMs ?? BASELINE_DEFAULTS.durationMs;
  }

  start(now: number): void {
    this.startT = now;
    this.buf = [];
  }

  push(s: CalcSample): void {
    if (this.startT === null || s.t < this.startT || s.t >= this.startT + this.durationMs) return;
    this.buf.push(s);
  }

  /** 0–1 share of the window that has passed (for a progress ring). */
  progress(now: number): number {
    if (this.startT === null) return 0;
    return Math.min(1, Math.max(0, (now - this.startT) / this.durationMs));
  }

  isDone(now: number): boolean {
    return this.startT !== null && now >= this.startT + this.durationMs;
  }

  finish(now: number): BaselineResult {
    const startT = this.startT ?? now;
    const endT = Math.min(now, startT + this.durationMs);
    return computeBaseline(this.buf, { startT, endT }, this.cfg);
  }
}
