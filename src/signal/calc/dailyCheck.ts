import { detectActivity, type ActivityConfig } from "./activity";
import { computeBaseline, type BaselineConfig, type BaselineResult } from "./baseline";
import type { ChildMessageKey } from "./messages";
import type { CalcSample } from "./sample";
import { typicalStepMs } from "./stats";
import { utteranceNasalance, type UtteranceConfig, type UtteranceNasalance } from "./utterance";

/**
 * Daily check before play (brief 4.8, ≈ 15 s): sit quietly → hum "มมม" → say "ปาปา" → result.
 * A well-fitted device reads the hum high and "ปาปา" low. If the two do not separate as they should, the child is
 * asked to refit the device or asked about a blocked nose, the day switches to games that do not measure, and the
 * day's data is flagged for the clinician. The streak is never affected (this module cannot even see it).
 *
 * Every threshold is a prototype default to validate with team adults and a Nasometer. For a child with marked
 * hypernasality the generic separation is wrong — derive per-child values with dailyCheckConfigFromReference().
 */
export const DAILY_CHECK_DEFAULTS = {
  /** Quiet window = the noise baseline (brief 4.2: 2–3 s). */
  settleMs: 3000,
  /** Hum window and "ปาปา" window: ~3 s each plus time to react. Total 10 s + instructions ≤ 15 s. */
  humMs: 3500,
  papaMs: 3500,
  /** Someone spoke, or the room was loud, in the quiet window → repeat it this many times, then noisyRoom (decision 10). */
  maxSettleRetries: 3,
  /** No data for longer than this in any step → noDevice. */
  maxGapMs: 1000,
  /** Hum nasalance below this = "mmm too low" → congested. Adults on a Nasometer read /m/ far above 50 %. */
  humMinPct: 50,
  /** Hum − papa below this many points = the device does not separate the two → refit. */
  minSeparationPts: 20,
  /**
   * Less usable speech than this in a step → tooQuiet. A quick "ปาปา" (two ~200 ms vowels, the first losing its
   * 50 ms onset hold) gives ≈ 350 ms, so the limit stays well below that.
   */
  minUsedMs: 250,
  baseline: {} as Partial<BaselineConfig>,
  activity: {} as Partial<ActivityConfig>,
  utterance: {} as Partial<UtteranceConfig>,
};

export type DailyCheckConfig = typeof DAILY_CHECK_DEFAULTS;
export type DailyCheckPhase = "idle" | "settle" | "hum" | "papa" | "result";
export type DailyCheckOutcome = "ok" | "refit" | "congested" | "tooQuiet" | "noDevice" | "noisyRoom";
/** Adult-facing reason (text in ADULT_TEXT.daily). */
export type DailyCheckDetail =
  | "separation-small"
  | "inverted"
  | "channel-dead"
  | "clipped"
  | "hum-low"
  | "hum-quiet"
  | "papa-quiet"
  | "spoke"
  | "room-too-loud"
  | "no-data";

export interface DailyCheckResult {
  outcome: DailyCheckOutcome;
  detail: DailyCheckDetail | null;
  /** Child-facing text key (CHILD_TEXT). */
  messageKey: ChildMessageKey;
  /** Mark today's data for the clinician (every outcome except ok). */
  flagForClinician: boolean;
  /** Today: offer games that do not measure (every outcome except ok, unless a retry succeeds). */
  switchToNonMeasuringGame: boolean;
  /** Running the check again may give ok (refit, too quiet, noisy room, no device). */
  canRetry: boolean;
  /** Always false: a failed check never breaks or changes a streak. */
  affectsStreak: false;
  humPct: number | undefined;
  papaPct: number | undefined;
  separationPts: number | undefined;
  baseline: BaselineResult | null;
  hum: UtteranceNasalance | null;
  papa: UtteranceNasalance | null;
  settleAttempts: number;
  startedAt: number;
  finishedAt: number;
}

export interface DailyCheckView {
  phase: DailyCheckPhase;
  /** What the child is asked to do now (or the result message). */
  promptKey: ChildMessageKey | null;
  phaseElapsedMs: number;
  phaseMs: number;
  /** 1 on the first quiet window, 2–4 on its repeats (promptKey then says why it repeats). */
  settleAttempt: number;
}

const OUTCOME_MESSAGE: Record<DailyCheckOutcome, ChildMessageKey> = {
  ok: "daily.ok",
  refit: "daily.refit",
  congested: "daily.congested",
  tooQuiet: "daily.tooQuiet",
  noDevice: "daily.noDevice",
  noisyRoom: "daily.noisyRoom",
};

const PROMPT: Record<"settle" | "hum" | "papa", ChildMessageKey> = {
  settle: "daily.prompt.settle",
  hum: "daily.prompt.hum",
  papa: "daily.prompt.papa",
};

const RETRYABLE: ReadonlySet<DailyCheckOutcome> = new Set(["refit", "tooQuiet", "noDevice", "noisyRoom"]);

/**
 * Per-child thresholds from the values recorded at the clinic (a good hum and a good "ปาปา" of that child):
 * humMinPct = reference hum − 15 points (≥ 20); minSeparationPts = half the reference separation (≥ 5).
 */
export function dailyCheckConfigFromReference(ref: { humPct: number; papaPct: number }): Pick<DailyCheckConfig, "humMinPct" | "minSeparationPts"> {
  return {
    humMinPct: Math.max(20, ref.humPct - 15),
    minSeparationPts: Math.max(5, (ref.humPct - ref.papaPct) / 2),
  };
}

export class DailyCheck {
  private readonly cfg: DailyCheckConfig;
  private ph: DailyCheckPhase = "idle";
  private phaseStart = 0;
  private startedAt = 0;
  private buf: CalcSample[] = [];
  private settleAttempts = 0;
  private baseline: BaselineResult | null = null;
  private hum: UtteranceNasalance | null = null;
  private res: DailyCheckResult | null = null;

  constructor(config: Partial<DailyCheckConfig> = {}) {
    this.cfg = { ...DAILY_CHECK_DEFAULTS, ...config };
  }

  start(now: number): void {
    this.ph = "settle";
    this.phaseStart = now;
    this.startedAt = now;
    this.buf = [];
    this.settleAttempts = 1;
    this.baseline = null;
    this.hum = null;
    this.res = null;
  }

  /**
   * Run the current step again from `now` and forget what it heard so far; finished steps stay. For a pause, a link
   * drop, or a spoken prompt before the step: it is not a repeat, so it never uses up a quiet attempt.
   */
  restartStep(now: number): void {
    if (this.ph === "settle" || this.ph === "hum" || this.ph === "papa") this.next(this.ph, now);
  }

  phase(): DailyCheckPhase {
    return this.ph;
  }

  result(): DailyCheckResult | null {
    return this.res;
  }

  /** Feed every device window (time order). Time in the sample also moves the steps along. */
  push(s: CalcSample): void {
    this.tick(s.t);
    if ((this.ph === "settle" || this.ph === "hum" || this.ph === "papa") && s.t >= this.phaseStart) this.buf.push(s);
  }

  /** Let time pass without data (call it from the game loop so a silent link still ends as noDevice). */
  tick(now: number): void {
    while (this.ph === "settle" || this.ph === "hum" || this.ph === "papa") {
      const end = this.phaseStart + this.phaseMs(this.ph);
      if (now < end) return;
      this.finishPhase(end);
    }
  }

  view(now: number): DailyCheckView {
    const active = this.ph === "settle" || this.ph === "hum" || this.ph === "papa";
    const again = this.ph === "settle" && this.settleAttempts > 1 ? this.baseline?.messageKey : null;
    return {
      phase: this.ph,
      promptKey: active ? (again ?? PROMPT[this.ph as "settle" | "hum" | "papa"]) : this.res ? this.res.messageKey : null,
      phaseElapsedMs: active ? Math.max(0, now - this.phaseStart) : 0,
      phaseMs: active ? this.phaseMs(this.ph) : 0,
      settleAttempt: this.settleAttempts,
    };
  }

  private phaseMs(p: DailyCheckPhase): number {
    return p === "settle" ? this.cfg.settleMs : p === "hum" ? this.cfg.humMs : p === "papa" ? this.cfg.papaMs : 0;
  }

  private maxGap(endT: number): number {
    if (this.buf.length === 0) return endT - this.phaseStart;
    let gap = Math.max(this.buf[0].t - this.phaseStart, endT - this.buf[this.buf.length - 1].t);
    for (let i = 1; i < this.buf.length; i++) gap = Math.max(gap, this.buf[i].t - this.buf[i - 1].t);
    return gap;
  }

  private next(phase: DailyCheckPhase, at: number): void {
    this.ph = phase;
    this.phaseStart = at;
    this.buf = [];
  }

  private measure(): UtteranceNasalance {
    const frames = detectActivity(this.buf, { baseline: this.baseline, config: this.cfg.activity });
    return utteranceNasalance(frames, { config: this.cfg.utterance });
  }

  private finishPhase(endT: number): void {
    if (this.maxGap(endT) > this.cfg.maxGapMs) return this.finish(endT, "noDevice", "no-data", null);

    if (this.ph === "settle") {
      const b = computeBaseline(this.buf, { startT: this.phaseStart, endT }, this.cfg.baseline);
      this.baseline = b;
      if (b.ok) return this.next("hum", endT);
      const first = b.problems[0];
      if (first === "too-few-samples") return this.finish(endT, "noDevice", "no-data", null);
      if (first === "nasal-dead" || first === "oral-dead") return this.finish(endT, "refit", "channel-dead", null);
      // someone spoke, the room was loud for a moment, or the window was cut short: try the quiet window again
      if (this.settleAttempts <= this.cfg.maxSettleRetries) {
        this.settleAttempts++;
        return this.next("settle", endT);
      }
      return this.finish(endT, "noisyRoom", first === "room-too-loud" ? "room-too-loud" : "spoke", null);
    }

    if (this.ph === "hum") {
      this.hum = this.measure();
      return this.next("papa", endT);
    }

    // papa: decide
    const hum = this.hum!;
    const papa = this.measure();
    const decided = this.decide(hum, papa);
    this.finish(endT, decided.outcome, decided.detail, papa);
  }

  private decide(hum: UtteranceNasalance, papa: UtteranceNasalance): { outcome: DailyCheckOutcome; detail: DailyCheckDetail | null } {
    const cfg = this.cfg;
    if (hum.flags.includes("clipped") || papa.flags.includes("clipped")) return { outcome: "refit", detail: "clipped" };
    if (hum.value === undefined || hum.usedMs < cfg.minUsedMs) return { outcome: "tooQuiet", detail: "hum-quiet" };
    if (papa.value === undefined || papa.usedMs < cfg.minUsedMs) return { outcome: "tooQuiet", detail: "papa-quiet" };
    if (papa.value >= hum.value) return { outcome: "refit", detail: "inverted" };
    if (hum.value < cfg.humMinPct) return { outcome: "congested", detail: "hum-low" };
    if (hum.value - papa.value < cfg.minSeparationPts) return { outcome: "refit", detail: "separation-small" };
    return { outcome: "ok", detail: null };
  }

  private finish(endT: number, outcome: DailyCheckOutcome, detail: DailyCheckDetail | null, papa: UtteranceNasalance | null): void {
    const measured = outcome !== "noDevice";
    const hum = measured ? this.hum : null;
    const p = measured ? papa : null;
    const humPct = hum?.usable ? hum.value : undefined;
    const papaPct = p?.usable ? p.value : undefined;
    this.ph = "result";
    this.buf = [];
    this.res = {
      outcome,
      detail,
      // a dead mic is a wiring fault: ask an adult rather than asking the child to refit again and again
      messageKey: detail === "channel-dead" ? "baseline.channel" : OUTCOME_MESSAGE[outcome],
      flagForClinician: outcome !== "ok",
      switchToNonMeasuringGame: outcome !== "ok",
      canRetry: RETRYABLE.has(outcome),
      affectsStreak: false,
      humPct,
      papaPct,
      separationPts: humPct !== undefined && papaPct !== undefined ? humPct - papaPct : undefined,
      baseline: this.baseline,
      hum,
      papa: p,
      settleAttempts: this.settleAttempts,
      startedAt: this.startedAt,
      finishedAt: endT,
    };
  }
}

/** Run the whole check over a recorded stream (replays, tests). `endT` defaults to one window past the last sample. */
export function runDailyCheck(
  samples: readonly CalcSample[],
  startT: number,
  config: Partial<DailyCheckConfig> = {},
  endT?: number,
): DailyCheckResult {
  const c = new DailyCheck(config);
  c.start(startT);
  for (const s of samples) c.push(s);
  const step = typicalStepMs(
    samples.map((s) => s.t),
    25,
  );
  c.tick(endT ?? (samples.length > 0 ? samples[samples.length - 1].t + step : startT + 1));
  const r = c.result();
  if (r) return r;
  // the stream ended before the check did: whatever is left is missing data
  c.tick(Number.MAX_SAFE_INTEGER);
  return c.result()!;
}
