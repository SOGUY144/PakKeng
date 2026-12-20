import { speechSegments, type ActivityFrame } from "./activity";
import type { AirflowRest } from "./baseline";
import { airflowOf } from "./sample";
import { madSd, mean, median, percentile, typicalStepMs } from "./stats";

/**
 * Nasal airflow (brief 4.2: "look at nasal airflow only where an oral-pressure consonant should be, and cut the
 * breaths between words"). There is no phoneme alignment, so this is an approximation:
 *
 * 1. Consonant windows: every speech-segment start and every sharp energy rise inside a segment (a stop's burst
 *    after its closure) is an onset; its window is [onset − preOnsetMs, onset + postOnsetMs] — the closure and burst,
 *    when the velum must be shut for oral pressure to build.
 * 2. Syllable plan (from the caller, who knows the word): onset i ↔ syllable i, and only syllables whose onset
 *    consonant is high-pressure (ป ต ก ส ช ฟ …) are judged. Nasal (ม น ง …), low-pressure (ย ว ล ร ห) and
 *    vowel-initial syllables are skipped. A plan that does not match the onsets found is never guessed at.
 * 3. Breaths: a run of airflow above rest lasting ≥ breathMinMs and lying mostly outside speech is a breath; its
 *    samples are removed from every window.
 *
 * Output: peak and mean airflow above the rest level over the judged windows. undefined — never 0 — when there is
 * no sensor data or nothing could be judged. Every default is a prototype value to validate with team adults.
 */
export const AIRFLOW_DEFAULTS = {
  /** Window before the onset: a word-initial voiceless stop closure is roughly 60–120 ms. */
  preOnsetMs: 80,
  /** Window after the onset: the burst and aspiration. */
  postOnsetMs: 40,
  /** A rise of this many dB within riseLookbackMs inside a segment = a new syllable onset. */
  onsetRiseDb: 9,
  riseLookbackMs: 75,
  /** Onsets closer than this are one onset (≈ 8 syllables per second at most). */
  minOnsetGapMs: 120,
  /** Airflow above rest for at least this long, mostly outside speech, is a breath (a leak on one /p/ is ~100 ms). */
  breathMinMs: 400,
  /** "Above rest" for breath runs = rest + this × rest robust SD (or breathMinDelta, whichever is larger). */
  breathAboveRestSd: 3,
  breathMinDelta: 0,
  /** Share of a run that must lie outside speech segments for it to be a breath. */
  breathOutsideShare: 0.5,
  /** Leak verdict: peak above rest > this × rest robust SD (or minLeakDelta, whichever is larger). */
  leakAboveRestSd: 4,
  /** Set this in the sensor's unit once the sensor is chosen and measured (0 = SD rule only). */
  minLeakDelta: 0,
  /** Pressure classes that are judged. */
  judge: ["high"] as readonly PressureClass[],
  /** Without a rest baseline: rest level = this percentile of the airflow outside speech. */
  restPercentile: 20,
};

export type AirflowConfig = typeof AIRFLOW_DEFAULTS;

/** Pressure class of a syllable's onset consonant (brief 4.6). "none" = vowel-initial. */
export type PressureClass = "high" | "low" | "nasal" | "none";

export interface PlannedSyllable {
  text?: string;
  pressure: PressureClass;
}

export interface ConsonantWindow {
  onsetT: number;
  startT: number;
  endT: number;
  syllableIndex: number | null;
  pressure: PressureClass | null;
  judged: boolean;
  excluded: null | "not-pressure" | "plan-mismatch" | "breath" | "no-samples";
  /** Airflow samples left after removing breath. */
  samples: number;
  /** Airflow minus rest level over those samples. */
  peak: number | undefined;
  mean: number | undefined;
}

export interface AirflowResult {
  /** The attempt has airflow data at all. */
  available: boolean;
  /** Highest airflow above rest in any judged window; undefined when nothing was judged. */
  emissionPeak: number | undefined;
  /** Mean airflow above rest over all judged-window samples. */
  emissionMean: number | undefined;
  /** emissionPeak > leakThreshold; undefined without a rest baseline, a usable threshold or a judged window. */
  leakDetected: boolean | undefined;
  leakThreshold: number | undefined;
  windowsUsed: number;
  windows: ConsonantWindow[];
  alignment: "none" | "matched" | "all-high" | "mismatch";
  restLevel: number | undefined;
  restSource: "baseline" | "attempt" | null;
  /** Total duration removed as breath. */
  breathMs: number;
  reason: null | "no-sensor" | "no-speech" | "no-rest" | "plan-mismatch" | "no-pressure-windows";
}

export interface AirflowOptions {
  /** BaselineResult.airflow — gives the rest level and the leak threshold. */
  rest?: AirflowRest | null;
  /** Syllables of the target word in order. Strongly recommended whenever the word has a nasal or low-pressure sound. */
  plan?: readonly PlannedSyllable[] | null;
  config?: Partial<AirflowConfig>;
}

/** Indices of syllable onsets: each segment start plus sharp rises inside segments. Needs level data for the rises. */
export function detectOnsets(frames: readonly ActivityFrame[], config: Partial<AirflowConfig> = {}): number[] {
  const cfg = { ...AIRFLOW_DEFAULTS, ...config };
  const out: number[] = [];
  for (const seg of speechSegments(frames)) {
    out.push(seg.startIndex);
    let lastT = frames[seg.startIndex].t;
    for (let i = seg.startIndex + 1; i <= seg.endIndex; i++) {
      const f = frames[i];
      if (!f.loud || f.levelDb === null || !Number.isFinite(f.levelDb) || f.t - lastT < cfg.minOnsetGapMs) continue;
      // compare like with like: band and wide-band levels differ by several dB for the same sound
      let minPrev = Number.POSITIVE_INFINITY;
      for (let j = i - 1; j >= 0 && frames[j].t >= f.t - cfg.riseLookbackMs; j--) {
        const l = frames[j].levelDb;
        if (frames[j].kind === f.kind && l !== null && Number.isFinite(l)) minPrev = Math.min(minPrev, l);
      }
      if (Number.isFinite(minPrev) && f.levelDb - minPrev >= cfg.onsetRiseDb) {
        out.push(i);
        lastT = f.t;
      }
    }
  }
  return out;
}

function emptyResult(available: boolean, reason: AirflowResult["reason"]): AirflowResult {
  return {
    available,
    emissionPeak: undefined,
    emissionMean: undefined,
    leakDetected: undefined,
    leakThreshold: undefined,
    windowsUsed: 0,
    windows: [],
    alignment: "none",
    restLevel: undefined,
    restSource: null,
    breathMs: 0,
    reason,
  };
}

export function nasalAirflow(frames: readonly ActivityFrame[], opts: AirflowOptions = {}): AirflowResult {
  const cfg: AirflowConfig = { ...AIRFLOW_DEFAULTS, ...opts.config };
  const flow = frames.map((f) => airflowOf(f.sample));
  if (flow.every((v) => v === null)) return emptyResult(false, "no-sensor");

  const segs = speechSegments(frames);
  const inSpeech = new Array<boolean>(frames.length).fill(false);
  for (const s of segs) for (let i = s.startIndex; i <= s.endIndex; i++) inSpeech[i] = true;

  // Rest level and spread: from the baseline, else a rough estimate from the airflow outside speech.
  let restLevel: number;
  let spread: number;
  let restSource: "baseline" | "attempt";
  if (opts.rest && Number.isFinite(opts.rest.median)) {
    restLevel = opts.rest.median;
    spread = opts.rest.robustSd > 0 ? opts.rest.robustSd : Math.max(0, opts.rest.sd || 0);
    restSource = "baseline";
  } else {
    const quiet = flow.filter((v, i): v is number => v !== null && !inSpeech[i]);
    if (quiet.length < 5) return { ...emptyResult(true, "no-rest") };
    restLevel = percentile(quiet, cfg.restPercentile);
    const lower = quiet.filter((v) => v <= median(quiet));
    spread = madSd(lower);
    restSource = "attempt";
  }

  // Breath runs: long stretches above rest that lie mostly outside speech.
  const step = typicalStepMs(
    frames.map((f) => f.t),
    25,
  );
  const above = restLevel + Math.max(cfg.breathAboveRestSd * spread, cfg.breathMinDelta);
  const breath = new Array<boolean>(frames.length).fill(false);
  let breathMs = 0;
  for (let i = 0; i < frames.length; ) {
    const v = flow[i];
    if (v === null || v <= above) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < frames.length && flow[j + 1] !== null && flow[j + 1]! > above) j++;
    const durationMs = frames[j].t - frames[i].t + step;
    let outside = 0;
    for (let k = i; k <= j; k++) if (!inSpeech[k]) outside++;
    if (durationMs >= cfg.breathMinMs && outside / (j - i + 1) >= cfg.breathOutsideShare) {
      for (let k = i; k <= j; k++) breath[k] = true;
      breathMs += durationMs;
    }
    i = j + 1;
  }

  const base = { available: true, restLevel, restSource, breathMs } as const;
  if (segs.length === 0) return { ...emptyResult(true, "no-speech"), ...base };

  const onsets = detectOnsets(frames, cfg);
  const plan = opts.plan ?? null;
  let alignment: AirflowResult["alignment"] = "none";
  let classOf: (k: number) => { idx: number | null; pressure: PressureClass | null } = () => ({ idx: null, pressure: null });
  if (plan) {
    if (plan.length === onsets.length) {
      alignment = "matched";
      classOf = (k) => ({ idx: k, pressure: plan[k].pressure });
    } else if (plan.length > 0 && plan.every((p) => p.pressure === "high")) {
      alignment = "all-high";
      classOf = () => ({ idx: null, pressure: "high" });
    } else {
      alignment = "mismatch";
    }
  }

  const judgedDeltas: number[] = [];
  let peak = Number.NEGATIVE_INFINITY;
  const windows: ConsonantWindow[] = onsets.map((fi, k) => {
    const onsetT = frames[fi].t;
    const startT = onsetT - cfg.preOnsetMs;
    const endT = onsetT + cfg.postOnsetMs;
    const { idx, pressure } = classOf(k);
    const w: ConsonantWindow = {
      onsetT,
      startT,
      endT,
      syllableIndex: idx,
      pressure,
      judged: false,
      excluded: null,
      samples: 0,
      peak: undefined,
      mean: undefined,
    };
    if (alignment === "mismatch") {
      w.excluded = "plan-mismatch";
      return w;
    }
    if (pressure !== null && !cfg.judge.includes(pressure)) {
      w.excluded = "not-pressure";
      return w;
    }
    const deltas: number[] = [];
    let sawBreath = false;
    for (let i = 0; i < frames.length; i++) {
      const t = frames[i].t;
      if (t < startT || t > endT || flow[i] === null) continue;
      if (breath[i]) {
        sawBreath = true;
        continue;
      }
      deltas.push(flow[i]! - restLevel);
    }
    w.samples = deltas.length;
    if (deltas.length === 0) {
      w.excluded = sawBreath ? "breath" : "no-samples";
      return w;
    }
    w.judged = true;
    w.peak = Math.max(...deltas);
    w.mean = mean(deltas);
    peak = Math.max(peak, w.peak);
    judgedDeltas.push(...deltas);
    return w;
  });

  const windowsUsed = windows.filter((w) => w.judged).length;
  // A threshold of 0 (constant sensor at rest and no minLeakDelta) would call any +1 count a leak: no verdict then.
  const rawThreshold = Math.max(cfg.leakAboveRestSd * spread, cfg.minLeakDelta);
  const leakThreshold = restSource === "baseline" && rawThreshold > 0 ? rawThreshold : undefined;
  const reason: AirflowResult["reason"] =
    alignment === "mismatch" ? "plan-mismatch" : windowsUsed === 0 ? "no-pressure-windows" : null;
  const emissionPeak = windowsUsed > 0 ? peak : undefined;

  return {
    ...base,
    emissionPeak,
    emissionMean: windowsUsed > 0 ? mean(judgedDeltas) : undefined,
    leakDetected: emissionPeak !== undefined && leakThreshold !== undefined ? emissionPeak > leakThreshold : undefined,
    leakThreshold,
    windowsUsed,
    windows,
    alignment,
    reason,
  };
}
