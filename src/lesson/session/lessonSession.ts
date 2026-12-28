import type { SignalFrame } from "../../signal/SignalProcessor";
import { unusableReason } from "../flow/judge";
import type { AttemptRecord, ClinicianAlert, DataSource, HintReason, ParentRating, UtteranceValues } from "../flow/types";
import { startWordFlow, stepWordFlow, type FlowContext, type FlowEvent, type FlowPhase, type WordFlowState } from "../flow/wordFlow";
import { UtteranceCapture, type CaptureEvent } from "./capture";

/**
 * Screen A (ครูพาพูด) without React or three: the per-word flow (#6) driven by the live signal, with the timers the
 * flow leaves to the UI and the day's sets. Decisions (design/README.md):
 *  4 — the progress bar counts every usable attempt, retries included (filled as soon as the child has spoken);
 *  5 — sets of 8, 3 a day (the therapist's plan can change both);
 *  6 — the mic listens by itself: 8 s of silence → the buddy says the word again, never counted;
 *  7 — the adult's button is optional and never holds the child: after ratingMs it closes as "not rated";
 *  8 — 3 not-yet in a row → an easier word + a note to the therapist (the flow does this; child copy has no blame words).
 * Timers run on the frame clock passed to tick() and the actions; a long gap between ticks (pause, hidden tab) shifts
 * them instead of letting them expire, and drops the half-heard utterance.
 */
export const LESSON_TIMINGS = {
  silenceMs: 8000,
  ratingMs: 6000,
  hintMs: 2600,
  celebrateMs: 1700,
  ackMs: 1500,
  stepBackMs: 2800,
  /** Never wait for the example forever: the screen normally reports the end of the buddy's word much sooner. */
  modelFallbackMs: 6000,
  /** A longer gap between two ticks means the lesson was paused or hidden. */
  gapMs: 500,
};
export type LessonTimings = typeof LESSON_TIMINGS;

export const LESSON_DEFAULTS = { setSize: 8, setsPerDay: 3 } as const;

/** playing = a word is on; setBreak = a set is full, waiting for "next set"; dayDone = all of today's sets are done. */
export type LessonStage = "playing" | "setBreak" | "dayDone";

export interface LessonPlan {
  childId: string;
  deviceId: string;
  source: DataSource;
  /** Item ids in order; the lesson cycles through them. */
  items: readonly string[];
  setSize?: number;
  setsPerDay?: number;
}

export interface LessonDeps extends Pick<FlowContext, "item" | "easierItem" | "example" | "config"> {
  onRecord?(record: AttemptRecord): void;
  /** Returns true when the note for the therapist was really saved (the screen says so only then). */
  onAlert?(alert: ClinicianAlert): boolean;
  /** Wall clock (epoch ms) stamped on records. Default Date.now. */
  clock?(): number;
  timings?: Partial<LessonTimings>;
}

/** A note for the therapist and whether it was saved. */
export type LessonAlert = ClinicianAlert & { saved: boolean };

/** What the screen shows (rebuilt on demand; `version` changes when phase, stage or progress change). */
export interface LessonView {
  stage: LessonStage;
  phase: FlowPhase;
  itemId: string;
  word: string;
  resonance: "oral" | "nasal";
  /** 1-based. */
  setNo: number;
  setsPerDay: number;
  setSize: number;
  /** Usable attempts in this set (can pass setSize by one or two when the child keeps talking). */
  spokenInSet: number;
  spokenToday: number;
  /** The child's turn is open (childTurn / awaitRating) and an utterance is being heard right now. */
  listening: boolean;
  speaking: boolean;
  /** awaitRating: ms left before the turn closes as "not rated". */
  ratingLeftMs: number | null;
  hint: { primary: HintReason; reasons: HintReason[] } | null;
  /** stepBack: the easier word coming next. */
  stepBackWord: string | null;
  notPassedStreak: number;
  stepBackAfter: number;
  lastValues: UtteranceValues | null;
  lastOutcome: AttemptRecord["outcome"] | null;
  aiWarning: string | null;
  alerts: readonly LessonAlert[];
  version: number;
}

const LISTENING: readonly FlowPhase[] = ["childTurn", "awaitRating"];

export class LessonSession {
  stage: LessonStage = "playing";
  flow: WordFlowState;
  setNo = 1;
  spokenInSet = 0;
  spokenToday = 0;
  lastValues: UtteranceValues | null = null;
  lastOutcome: AttemptRecord["outcome"] | null = null;
  readonly alerts: LessonAlert[] = [];
  version = 0;

  private readonly ctx: FlowContext;
  private readonly t: LessonTimings;
  private readonly setSize: number;
  private readonly setsPerDay: number;
  private readonly capture = new UtteranceCapture();
  private readonly clock: () => number;
  private index = 0;
  private deadline: number | null = null;
  private lastTick: number | null = null;
  readonly plan: LessonPlan;
  private readonly deps: LessonDeps;

  constructor(plan: LessonPlan, deps: LessonDeps, now: number) {
    if (plan.items.length === 0) throw new Error("a lesson needs at least one item");
    this.plan = plan;
    this.deps = deps;
    this.ctx = {
      childId: plan.childId,
      deviceId: plan.deviceId,
      source: plan.source,
      item: deps.item,
      easierItem: deps.easierItem,
      example: deps.example,
      config: deps.config,
    };
    this.t = { ...LESSON_TIMINGS, ...deps.timings };
    this.setSize = Math.max(1, Math.floor(plan.setSize ?? LESSON_DEFAULTS.setSize));
    this.setsPerDay = Math.max(1, Math.floor(plan.setsPerDay ?? LESSON_DEFAULTS.setsPerDay));
    this.clock = deps.clock ?? (() => Date.now());
    this.flow = startWordFlow(plan.items[0], this.ctx);
    this.enter(now);
  }

  get phase(): FlowPhase {
    return this.flow.phase;
  }

  get setFull(): boolean {
    return this.spokenInSet >= this.setSize;
  }

  /** Called every animation frame with the live frame. */
  tick(frame: SignalFrame, now: number): void {
    if (this.lastTick !== null && now - this.lastTick > this.t.gapMs) {
      // paused or hidden: nothing heard in between counts, and no timer ran out while away
      if (this.deadline !== null) this.deadline += now - this.lastTick;
      this.capture.reset();
    }
    this.lastTick = now;
    if (this.stage !== "playing") return;
    const phase = this.flow.phase;

    if (LISTENING.includes(phase)) {
      const ev = this.capture.push(frame, now, this.clock(), true);
      if (ev && this.onCapture(ev, now)) return;
    }
    if (this.deadline === null || now < this.deadline) return;
    // a timer ran out
    switch (phase) {
      case "modelDemo":
        this.send({ type: "demoDone" }, now);
        break;
      case "modelReplay":
        this.send({ type: "replayDone" }, now);
        break;
      case "childTurn":
        if (!this.capture.speaking) this.send({ type: "silence" }, now);
        break;
      case "awaitRating":
        this.send({ type: "noRating" }, now);
        break;
      case "hint":
        this.send({ type: "hintDone" }, now);
        break;
      case "celebrate":
        this.send({ type: "celebrateDone" }, now);
        break;
      case "valuesOnlyAck":
        this.send({ type: "ackDone" }, now);
        break;
      case "stepBack":
        this.send({ type: "stepBackDone" }, now);
        break;
      default:
        break;
    }
  }

  /** The buddy finished saying the word (animation and voice both ended, or the voice failed). */
  modelDone(now: number): void {
    if (this.flow.phase === "modelDemo") this.send({ type: "demoDone" }, now);
    else if (this.flow.phase === "modelReplay") this.send({ type: "replayDone" }, now);
  }

  /** The child taps "ฟังอีกครั้ง" on their turn: the buddy says the word again (not counted, no penalty). */
  listenAgain(now: number): void {
    if (this.flow.phase === "childTurn" && !this.capture.speaking) this.send({ type: "silence" }, now);
  }

  rate(rating: ParentRating, now: number, heardAs?: string | null): void {
    this.send({ type: "rate", rating, heardAs: heardAs ?? null }, now);
  }

  noRating(now: number): void {
    this.send({ type: "noRating" }, now);
  }

  /** Leave this word now (never counted against the child). */
  skip(now: number): void {
    if (this.stage !== "playing") return;
    this.send({ type: "skip" }, now);
  }

  /**
   * The child is leaving (another page, the tab hidden or closed). A try still waiting for the adult's optional button is
   * saved now, not rated and with no effect on the three in a row; it is then no longer waiting, so it is never saved
   * twice. With nothing waiting this changes nothing: the same lesson can go on.
   */
  leave(now: number): void {
    if (this.flow.phase === "awaitRating") this.skip(now);
  }

  /** "ไปชุดต่อไป" after a full set. */
  continueAfterBreak(now: number): void {
    if (this.stage !== "setBreak") return;
    this.setNo += 1;
    this.spokenInSet = 0;
    this.stage = "playing";
    this.version += 1;
    if (this.flow.phase === "done") this.nextWord(now);
    else if (this.flow.phase === "childTurn") this.send({ type: "silence" }, now); // the buddy says the word again first
    else this.enter(now);
  }

  /** Pause / restart from the game runtime: the half-heard utterance is dropped, never judged. */
  interrupt(): void {
    this.capture.reset();
  }

  /** `now` defaults to the last tick's clock (a render can read the view without calling a clock itself). */
  view(now: number = this.lastTick ?? 0): LessonView {
    const f = this.flow;
    return {
      stage: this.stage,
      phase: f.phase,
      itemId: f.item.id,
      word: f.item.word,
      resonance: f.item.resonance,
      setNo: this.setNo,
      setsPerDay: this.setsPerDay,
      setSize: this.setSize,
      spokenInSet: this.spokenInSet,
      spokenToday: this.spokenToday,
      listening: this.stage === "playing" && LISTENING.includes(f.phase),
      speaking: this.capture.speaking,
      ratingLeftMs: f.phase === "awaitRating" && this.deadline !== null ? Math.max(0, this.deadline - now) : null,
      hint: f.hint,
      stepBackWord: f.phase === "stepBack" && f.stepBackTo ? (this.ctx.item(f.stepBackTo)?.word ?? null) : null,
      notPassedStreak: f.notPassedStreak,
      stepBackAfter: Math.max(1, Math.floor(this.ctx.config?.stepBackAfter ?? 3)),
      lastValues: this.lastValues,
      lastOutcome: this.lastOutcome,
      aiWarning: f.example?.aiWarning ?? null,
      alerts: this.alerts,
      version: this.version,
    };
  }

  /** Returns true when the capture event changed the phase (the timer check is skipped for this tick). */
  private onCapture(ev: CaptureEvent, now: number): boolean {
    if (ev.kind === "start") {
      // the child is speaking: the silence timer waits for the end of the utterance
      if (this.flow.phase === "childTurn") this.deadline = null;
      return false;
    }
    if (ev.kind === "dropped") {
      if (this.flow.phase === "childTurn") this.deadline = now + this.t.silenceMs;
      return false;
    }
    const usable = unusableReason(ev.attempt.values) === null;
    const changed = this.send({ type: "attempt", attempt: ev.attempt }, now);
    if (changed && usable) {
      // decision 4: the bar moves as soon as the child has spoken (the adult's button can come later or never)
      this.spokenInSet += 1;
      this.spokenToday += 1;
      this.version += 1;
    }
    if (changed && this.flow.phase === "childTurn") this.deadline = now + this.t.silenceMs;
    return changed;
  }

  private send(event: FlowEvent, now: number): boolean {
    const res = stepWordFlow(this.flow, event, this.clock(), this.ctx);
    if (res.ignored) return false;
    for (const e of res.effects) {
      if (e.type === "record") {
        this.lastValues = {
          nasalance: e.record.nasalance,
          levels: e.record.levels,
          loudEnough: e.record.loudEnough,
          ...(e.record.airflow !== undefined ? { airflow: e.record.airflow } : {}),
        };
        this.lastOutcome = e.record.outcome;
        this.deps.onRecord?.(e.record);
      } else {
        this.alerts.push({ ...e.alert, saved: this.deps.onAlert?.(e.alert) === true });
      }
    }
    const phaseChanged = res.state.phase !== this.flow.phase || res.state.item.id !== this.flow.item.id;
    this.flow = res.state;
    if (phaseChanged) this.enter(now);
    else if (this.flow.phase === "awaitRating") this.deadline = now + this.t.ratingMs; // a new attempt while waiting
    this.version += 1;
    return true;
  }

  /** Entering the flow's current phase: set its timer, close or keep the mic. */
  private enter(now: number): void {
    const phase = this.flow.phase;
    if (!LISTENING.includes(phase)) this.capture.reset();
    switch (phase) {
      case "modelDemo":
      case "modelReplay":
        this.deadline = now + this.t.modelFallbackMs;
        break;
      case "childTurn":
        if (this.setFull) {
          this.toBreak();
          return;
        }
        this.deadline = now + this.t.silenceMs;
        break;
      case "awaitRating":
        this.deadline = now + this.t.ratingMs;
        break;
      case "hint":
        this.deadline = now + this.t.hintMs;
        break;
      case "celebrate":
        this.deadline = now + this.t.celebrateMs;
        break;
      case "valuesOnlyAck":
        this.deadline = now + this.t.ackMs;
        break;
      case "stepBack":
        this.deadline = now + this.t.stepBackMs;
        break;
      case "done":
        this.deadline = null;
        this.nextWord(now);
        return;
    }
    this.version += 1;
  }

  private nextWord(now: number): void {
    if (this.setFull) {
      this.toBreak();
      return;
    }
    this.index = (this.index + 1) % this.plan.items.length;
    this.flow = startWordFlow(this.plan.items[this.index], this.ctx);
    this.enter(now);
  }

  private toBreak(): void {
    this.capture.reset();
    this.deadline = null;
    this.stage = this.setNo >= this.setsPerDay ? "dayDone" : "setBreak";
    this.version += 1;
  }
}
