import { speechSegments, type ActivityFrame } from "./activity";
import { rmsPair, type ChannelPair } from "./sample";
import { mean, median, typicalStepMs } from "./stats";

/**
 * Nasalance of one utterance (one attempt at a word) from the windows activity.ts marked `useForNasalance`.
 *
 * value = 100 · ΣA_n / (ΣA_n + ΣA_o) over those windows (A = band RMS amplitude, as in the firmware), i.e. each
 * window's ratio weighted by its amplitude. The mean of per-window ratios is reported beside it as
 * `meanFrameRatio` for comparison with a Nasometer-style average. Why the sum ratio is the main value:
 * docs/SIGNAL_MATH.md ("Utterance nasalance") and the test "ratio of sums vs mean of frame ratios".
 */
export const UTTERANCE_DEFAULTS = {
  /** Less used speech than this is too short to judge (same as SEGMENTER_DEFAULTS.minSegmentMs). */
  minUsedMs: 150,
  /** Clipping in more than this share of the speech windows makes the attempt unusable (DECISIONS: 20 %). */
  maxClipFraction: 0.2,
  /** A channel whose median level over the used windows is less than this above its floor is "weak". */
  weakAboveFloorDb: 6,
  /** Fewer used windows than this share of the speech windows → low-coverage (informational). */
  minCoverage: 0.3,
  /** Window length when it cannot be read from the sample times (firmware default 25 ms). */
  frameMs: 25,
};

export type UtteranceConfig = typeof UTTERANCE_DEFAULTS;

export type UtteranceFlag =
  /** Blocking: nothing to measure. */
  | "no-speech"
  /** Blocking: less than minUsedMs of usable speech. */
  | "too-short"
  /** Blocking: too much clipping. */
  | "clipped"
  /** Blocking: speech windows were found but none carried a usable amplitude pair or nasalPercent. */
  | "no-value"
  /** The nasal channel barely rose above its floor: the value is an upper bound limited by room noise. */
  | "nasal-weak"
  /** The oral channel barely rose above its floor (expected for a hum, odd for /pa/). */
  | "oral-weak"
  | "low-coverage"
  /** Some used windows had no level data: the loudness rule was not applied (firmware only). */
  | "no-level-check"
  /** Some used windows had no noise floor: only the absolute loudness rule was applied. */
  | "no-baseline";

const BLOCKING: ReadonlySet<UtteranceFlag> = new Set(["no-speech", "too-short", "clipped", "no-value"]);

export interface UtteranceNasalance {
  /** 0–100; undefined when no window was usable (never 0). */
  value: number | undefined;
  method: "rms-sum-ratio" | "percent-mean" | null;
  /** Mean of the per-window ratios over the same windows (Nasometer-style), for comparison. */
  meanFrameRatio: number | undefined;
  /** Windows that went into `value` (useForNasalance and carrying the data the method needs). */
  framesUsed: number;
  /** Windows inside speech segments (onset hold and hangover included). */
  framesActive: number;
  usedMs: number;
  /** framesUsed / framesActive (0 when there was no speech). */
  coverage: number;
  /** Share of the speech windows with clip = true. */
  clipFraction: number;
  flags: UtteranceFlag[];
  /** No blocking flag. */
  usable: boolean;
  noiseSubtracted: boolean;
}

export interface UtteranceOptions {
  config?: Partial<UtteranceConfig>;
  /**
   * Band noise RMS per channel (BaselineResult.bandRms). When given, each window's amplitude becomes
   * √max(0, rms² − noise²) before the ratio. Off by default: it assumes steady noise; validate first.
   */
  noiseRms?: { nasal: number | null; oral: number | null } | null;
}

/** 100·ΣA_n/(ΣA_n+ΣA_o); undefined for no data or zero total. */
export function ratioOfSums(pairs: readonly ChannelPair[]): number | undefined {
  let n = 0;
  let o = 0;
  for (const p of pairs) {
    n += p.nasal;
    o += p.oral;
  }
  return n + o > 0 ? (100 * n) / (n + o) : undefined;
}

/** Mean over windows of 100·A_n/(A_n+A_o), skipping windows with zero total; undefined for none. */
export function meanOfFrameRatios(pairs: readonly ChannelPair[]): number | undefined {
  const r = pairs.filter((p) => p.nasal + p.oral > 0).map((p) => (100 * p.nasal) / (p.nasal + p.oral));
  return r.length > 0 ? mean(r) : undefined;
}

function subtract(rms: number, noise: number | null | undefined): number {
  if (noise === null || noise === undefined || !(noise > 0)) return rms;
  return Math.sqrt(Math.max(0, rms * rms - noise * noise));
}

export function utteranceNasalance(frames: readonly ActivityFrame[], opts: UtteranceOptions = {}): UtteranceNasalance {
  const cfg: UtteranceConfig = { ...UTTERANCE_DEFAULTS, ...opts.config };
  const step = typicalStepMs(
    frames.map((f) => f.t),
    cfg.frameMs,
  );

  let framesActive = 0;
  let clipped = 0;
  for (const seg of speechSegments(frames)) {
    for (let i = seg.startIndex; i <= seg.endIndex; i++) {
      framesActive++;
      if (frames[i].sample.clip === true) clipped++;
    }
  }
  const clipFraction = framesActive > 0 ? clipped / framesActive : 0;

  const speech = frames.filter((f) => f.useForNasalance);
  const flags: UtteranceFlag[] = [];

  let value: number | undefined;
  let meanFrameRatio: number | undefined;
  let method: UtteranceNasalance["method"] = null;
  let noiseSubtracted = false;
  let used: ActivityFrame[] = [];

  if (speech.length === 0) {
    flags.push("no-speech");
  } else {
    // Band RMS pairs where present (a window without the pair is left out, not the whole attempt);
    // the device's nasalPercent only when no window has the pair.
    const withPair = speech.filter((f) => rmsPair(f.sample) !== null);
    if (withPair.length > 0) {
      const noise = opts.noiseRms;
      noiseSubtracted = !!noise && (noise.nasal ?? 0) > 0 && (noise.oral ?? 0) > 0;
      const amps = withPair.map((f) => {
        const p = rmsPair(f.sample)!;
        return noiseSubtracted ? { nasal: subtract(p.nasal, noise!.nasal), oral: subtract(p.oral, noise!.oral) } : p;
      });
      value = ratioOfSums(amps);
      meanFrameRatio = meanOfFrameRatios(amps);
      method = "rms-sum-ratio";
      used = withPair;
    } else {
      used = speech.filter((f) => typeof f.sample.nasalPercent === "number" && Number.isFinite(f.sample.nasalPercent));
      if (used.length > 0) {
        value = mean(used.map((f) => f.sample.nasalPercent!));
        meanFrameRatio = value;
        method = "percent-mean";
      }
    }
    if (value === undefined) flags.push("no-value");
    else if (used.length * step < cfg.minUsedMs) flags.push("too-short");
  }
  const usedMs = used.length * step;
  const coverage = framesActive > 0 ? used.length / framesActive : 0;
  if (clipFraction > cfg.maxClipFraction) flags.push("clipped");

  if (used.length > 0) {
    const weak = (pick: (f: ActivityFrame) => number | null) => {
      const ups = used.map(pick).filter((v) => v !== null);
      return ups.length > used.length / 2 && median(ups) < cfg.weakAboveFloorDb;
    };
    if (weak((f) => f.nasalAboveDb)) flags.push("nasal-weak");
    if (weak((f) => f.oralAboveDb)) flags.push("oral-weak");
    if (coverage < cfg.minCoverage) flags.push("low-coverage");
    if (used.some((f) => f.kind === null)) flags.push("no-level-check");
    else if (used.some((f) => f.aboveFloorDb === null)) flags.push("no-baseline");
  }

  return {
    value,
    method,
    meanFrameRatio,
    framesUsed: used.length,
    framesActive,
    usedMs,
    coverage,
    clipFraction,
    flags,
    usable: !flags.some((f) => BLOCKING.has(f)),
    noiseSubtracted,
  };
}
