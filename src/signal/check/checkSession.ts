import { DAILY_CHECK_DEFAULTS, DailyCheck, type DailyCheckConfig, type DailyCheckResult } from "../calc/dailyCheck";
import type { ChildMessageKey } from "../calc/messages";
import type { CalcSample } from "../calc/sample";

/**
 * The pre-play check as the child lives it (screen B), around the measuring logic of DailyCheck:
 *
 *   prompt (the bunny speaks, the mic is not listened to) → listen → next step's prompt → … → result
 *
 * - The mic never hears the bunny: every window that arrives during a prompt is dropped, and listening opens only
 *   after the voice has ended and its echo has died away (decision 6's condition).
 * - A pause, a hidden tab or a lost signal runs the SAME step again from its prompt. None of them is a try.
 * - Decision 10: the quiet step repeats 3 times (DailyCheck), the whole check twice, then the way out is the
 *   listening game that measures nothing (decision 9). A device that is not there never uses up a repeat.
 *
 * Which results may run again and which send the child to the listening game comes from the result itself
 * (canRetry / switchToNonMeasuringGame), never from a second table here. No React, no signal source.
 */
export const CHECK_SESSION_DEFAULTS = {
  /** The whole check may run again this many times (decision 10). */
  maxRepeats: 2,
  /** A prompt stays at least this long, so it can be read when the device has no Thai voice. */
  promptMinMs: 1500,
  /** Quiet kept between the end of the bunny's voice and the open mic (speaker echo in the room). */
  promptTailMs: 300,
  /** A voice that never reports its end cannot hold the check for longer than this. */
  promptMaxMs: 9000,
  /** No data for longer than this while listening = the signal is lost: wait, do not judge. */
  lostMs: DAILY_CHECK_DEFAULTS.maxGapMs,
  /** Wait this long for the signal to come back (a Wi-Fi reconnect) before saying the device is not found. */
  reconnectMs: 8000,
  /** Data with holes in the quiet step: ask for quiet again this many times before telling the adult. */
  maxPatchy: 3,
  /** After "ready", the lesson opens by itself. */
  autoGoMs: 3000,
  check: {} as Partial<DailyCheckConfig>,
};

export type CheckSessionConfig = typeof CHECK_SESSION_DEFAULTS;
export type CheckStage = "prompt" | "listen" | "waiting" | "result";
export type CheckStep = "settle" | "hum" | "papa";
/** What the result screen offers. */
export type CheckNext = "lesson" | "retryOrListen" | "listen";

export interface CheckView {
  stage: CheckStage;
  /** The step being asked for (the last one once there is a result). */
  step: CheckStep;
  /** What the bunny says now: the step's prompt, why the quiet step repeats, or the result. */
  promptKey: ChildMessageKey | null;
  /** Changes with every new prompt: pass it back to promptDone(). */
  promptId: number;
  /** Time into the listening part of this step (0 while the bunny speaks). */
  stepElapsedMs: number;
  /** Listening time left / in all on the ring: the quiet step alone, then hum + ปาปา together. */
  leftMs: number;
  totalMs: number;
  /** 1 on the first quiet try, 2–4 on its repeats. */
  settleAttempt: number;
  result: DailyCheckResult | null;
  next: CheckNext | null;
  /** How many times the whole check may still run again. */
  repeatsLeft: number;
  /** "Ready" only: ms until the lesson opens by itself (0 = now). */
  autoInMs: number | null;
  /** The device is there, but its data keeps having holes (outcome noDevice while packets still arrive). */
  patchy: boolean;
}

export class CheckSession {
  private readonly cfg: CheckSessionConfig;
  private readonly times: { settle: number; hum: number; papa: number };
  private check: DailyCheck;
  private started = false;
  private stage: CheckStage = "prompt";
  private step: CheckStep = "settle";
  private promptId = 1;
  /** null = the prompt starts at the next tick (so a pause of any length costs nothing). */
  private promptAt: number | null = null;
  private spokenAt: number | null = null;
  private listenAt = 0;
  private heardAt = 0;
  private waitAt = 0;
  private okAt: number | null = null;
  /** The result says "no device" because the signal went away, so its return starts the check again. */
  private lost = false;
  private repeats = 0;
  private holes = 0;
  private listening = false;

  constructor(config: Partial<CheckSessionConfig> = {}) {
    this.cfg = { ...CHECK_SESSION_DEFAULTS, ...config };
    const c = { ...DAILY_CHECK_DEFAULTS, ...this.cfg.check };
    this.times = { settle: c.settleMs, hum: c.humMs, papa: c.papaMs };
    this.check = new DailyCheck(this.cfg.check);
  }

  /** One animation frame: every window that arrived since the last one, and the time on the same clock. */
  tick(samples: readonly CalcSample[], now: number): void {
    if (!this.started) {
      this.check.start(now);
      this.started = true;
    }
    switch (this.stage) {
      case "prompt":
        return this.tickPrompt(now);
      case "listen":
        return this.tickListen(samples, now);
      case "waiting":
        if (samples.length > 0) return this.ask();
        if (now - this.waitAt >= this.cfg.reconnectMs) {
          this.check.tick(now); // the step ran out without data: DailyCheck itself says noDevice
          this.lost = true;
          this.stage = "result";
        }
        return;
      case "result":
        if (this.lost && !this.listening && samples.length > 0) return this.fresh();
        if (this.next() === "lesson") this.okAt ??= now;
    }
  }

  /** The bunny's voice and mouth have both finished prompt `id`. */
  promptDone(id: number, now: number): void {
    if (this.stage === "prompt" && id === this.promptId) this.spokenAt ??= now;
  }

  /** Pause or hidden tab (called by the runtime): the same step again, prompt first. Never counted. */
  interrupt(): void {
    if (this.stage === "result") this.okAt = null;
    else this.ask();
  }

  /** Run the whole check again. False when the result does not offer it. */
  retry(): boolean {
    if (this.stage !== "result" || this.next() !== "retryOrListen") return false;
    if (this.check.result()?.outcome !== "noDevice") this.repeats += 1;
    this.holes = 0;
    this.fresh();
    return true;
  }

  /** The adult says the nose is blocked, or prefers the listening game today. */
  chooseListening(): void {
    if (this.stage === "result" && this.next() !== "lesson") this.listening = true;
  }

  view(now: number): CheckView {
    const inner = this.check.view(now);
    const stepElapsedMs = this.stage === "listen" ? Math.max(0, now - this.listenAt) : 0;
    const rest = this.step === "settle" ? this.times.settle : this.step === "hum" ? this.times.hum + this.times.papa : this.times.papa;
    const next = this.next();
    return {
      stage: this.stage,
      step: this.step,
      promptKey: this.started ? inner.promptKey : "daily.prompt.settle",
      promptId: this.promptId,
      stepElapsedMs,
      leftMs: this.stage === "result" ? 0 : Math.max(0, rest - stepElapsedMs),
      totalMs: this.step === "settle" ? this.times.settle : this.times.hum + this.times.papa,
      settleAttempt: Math.max(1, inner.settleAttempt),
      result: this.stage === "result" ? this.check.result() : null,
      next,
      repeatsLeft: Math.max(0, this.cfg.maxRepeats - this.repeats),
      autoInMs: next === "lesson" ? Math.max(0, this.cfg.autoGoMs - (this.okAt === null ? 0 : now - this.okAt)) : null,
      patchy: this.stage === "result" && !this.lost && this.check.result()?.outcome === "noDevice",
    };
  }

  private next(): CheckNext | null {
    const r = this.stage === "result" ? this.check.result() : null;
    if (!r) return null;
    if (!r.switchToNonMeasuringGame) return "lesson";
    if (this.listening || !r.canRetry) return "listen";
    return r.outcome === "noDevice" || this.repeats < this.cfg.maxRepeats ? "retryOrListen" : "listen";
  }

  private tickPrompt(now: number): void {
    this.promptAt ??= now;
    const spoken = this.spokenAt !== null && now - this.spokenAt >= this.cfg.promptTailMs && now - this.promptAt >= this.cfg.promptMinMs;
    if (!spoken && now - this.promptAt < this.cfg.promptMaxMs) return;
    this.check.restartStep(now);
    this.listenAt = now;
    this.heardAt = now;
    this.stage = "listen";
  }

  private tickListen(samples: readonly CalcSample[], now: number): void {
    const attempt = this.check.view(now).settleAttempt;
    const moved = () => this.check.phase() !== this.step || this.check.view(now).settleAttempt !== attempt;
    for (const s of samples) {
      if (s.t < this.listenAt) continue; // recorded while the bunny was still speaking
      if (s.t - this.heardAt > this.cfg.lostMs) return this.wait(now);
      this.heardAt = s.t;
      this.check.push(s);
      if (moved()) return this.advance();
    }
    if (now - this.heardAt > this.cfg.lostMs) return this.wait(now);
    this.check.tick(now);
    if (moved()) this.advance();
  }

  /** DailyCheck went on: to its result, to the next step, or to the quiet step again. */
  private advance(): void {
    const p = this.check.phase();
    if (p === "settle" || p === "hum" || p === "papa") {
      this.step = p;
      this.ask();
    } else if (this.check.result()?.outcome === "noDevice" && this.holes < this.cfg.maxPatchy) {
      // packets do arrive, only not often enough to measure the room: not a missing device, and never a try
      this.holes += 1;
      this.fresh();
    } else {
      this.stage = "result";
      this.okAt = null;
    }
  }

  private wait(now: number): void {
    this.stage = "waiting";
    this.waitAt = now;
  }

  private ask(): void {
    this.stage = "prompt";
    this.promptId += 1;
    this.promptAt = null;
    this.spokenAt = null;
  }

  private fresh(): void {
    this.check = new DailyCheck(this.cfg.check);
    this.started = false;
    this.step = "settle";
    this.lost = false;
    this.listening = false;
    this.okAt = null;
    this.ask();
  }
}
