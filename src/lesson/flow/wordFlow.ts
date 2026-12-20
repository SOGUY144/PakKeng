/**
 * Per-word lesson flow (brief 4.4): a pure reducer plus a small driver.
 *
 *   modelDemo → childTurn → awaitRating → (judge) → celebrate → done(passed)
 *                                                 → valuesOnlyAck → done(valuesOnly)      [no parent rating]
 *                                                 → hint → modelReplay → childTurn        [not yet]
 *                                                 → stepBack → modelDemo (easier item)    [3 not-yet in a row]
 *               childTurn → (unusable signal) → hint → modelReplay → childTurn            [not counted, no rating asked]
 *
 * - Never a dead-end lock: every phase except `done` accepts `skip` and at least one way forward (ACCEPTED_EVENTS).
 * - Deterministic: the reducer reads time only from its `at` argument and has no randomness.
 * - Every captured attempt becomes exactly one AttemptRecord (judged, unusable, or closed unrated by skip / a new
 *   attempt). Records and clinician alerts are returned as data; createWordFlow() hands them to the injected sinks
 *   and keeps going if storage fails.
 * The UI (#5 character, lesson screen) sends the events; this module never touches audio, timers or the screen.
 */
import { HINT_PRIORITY, judgeAttempt, unusableReason, type Judgement, type WordEvidence } from "./judge";
import type {
  AlertSink,
  AttemptRecord,
  AttemptSink,
  ClinicianAlert,
  DataSource,
  ExampleChoice,
  HintReason,
  LessonItemRef,
  ParentRating,
  UtteranceValues,
} from "./types";

export type FlowPhase =
  | "modelDemo" // the character says the word once, with the correct airflow picture (mic not listening)
  | "childTurn" // live values on screen; waiting for the child's utterance
  | "awaitRating" // the parent presses เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง (or skips)
  | "celebrate" // short celebration of a full pass
  | "valuesOnlyAck" // values fine but nobody rated the word: a thank-you, not a pass
  | "hint" // gentle cue showing which part to work on
  | "modelReplay" // the character says the word again before the retry
  | "stepBack" // "let's try this one first" before an easier item
  | "done"; // the word is finished; the lesson runner picks the next item

/** One utterance captured during the child's turn (values from #2, sequence numbers and clip from the device). */
export interface CapturedAttempt {
  values: UtteranceValues;
  /** Epoch ms. */
  startedAt: number;
  endedAt: number;
  seq: { first: number; last: number } | null;
  audioRef: string | null;
  /** Whether the live airflow picture was shown during this turn (the cue-fading schedule decides, brief 4.7). */
  liveVisual: boolean;
}

export type FlowEvent =
  | { type: "demoDone" } // the model's example ended (or failed to play — never wait on audio)
  | { type: "attempt"; attempt: CapturedAttempt }
  | { type: "silence" } // the turn timed out with no speech: listen to the model again, no penalty
  | { type: "rate"; rating: ParentRating; heardAs?: string | null }
  | { type: "noRating" } // the parent skipped or timed out
  | { type: "hintDone" }
  | { type: "replayDone" }
  | { type: "celebrateDone" }
  | { type: "ackDone" }
  | { type: "stepBackDone" }
  | { type: "skip" }; // leave this word now (child or parent); never counted against the child

/** Events each phase reacts to; anything else is ignored. The UI can use this to enable its controls. */
export const ACCEPTED_EVENTS: Readonly<Record<FlowPhase, readonly FlowEvent["type"][]>> = {
  modelDemo: ["demoDone", "skip"],
  childTurn: ["attempt", "silence", "skip"],
  // a new attempt while waiting for the parent closes the previous one unrated (it is recorded, not lost)
  awaitRating: ["rate", "noRating", "attempt", "skip"],
  celebrate: ["celebrateDone", "skip"],
  valuesOnlyAck: ["ackDone", "skip"],
  hint: ["hintDone", "skip"],
  modelReplay: ["replayDone", "skip"],
  stepBack: ["stepBackDone", "skip"],
  done: [],
};

export interface FlowConfig {
  /** Not-passed attempts in a row on one item before stepping back (brief: 3). */
  stepBackAfter: number;
  /** "ask" = wait for the parent's button after each usable attempt; "absent" = judge at once, as values-only. */
  parentRating: "ask" | "absent";
}

export const DEFAULT_FLOW_CONFIG: FlowConfig = { stepBackAfter: 3, parentRating: "ask" };

/** Pure dependencies of the reducer. */
export interface FlowContext {
  childId: string;
  deviceId: string;
  /** device = real hardware, mock = simulated signal (demo mode). Copied onto every record and alert. */
  source: DataSource;
  /** Word bank lookup (#7): word, resonance and this child's threshold for the item. */
  item(id: string): LessonItemRef | undefined;
  /** Word bank (#7): the easier item to step back to, or null when there is none. */
  easierItem(itemId: string): string | null;
  /** Example voice registry (voices.ts): which example the character plays. Absent = no example info recorded. */
  example?(word: string, childId: string): ExampleChoice;
  config?: Partial<FlowConfig>;
}

export interface WordFlowState {
  phase: FlowPhase;
  item: LessonItemRef;
  /** The item this flow started on (before any step-back). */
  startItemId: string;
  example: ExampleChoice | null;
  /** Attempts recorded on the current item. */
  attemptNo: number;
  /** Not-passed attempts in a row on the current item (values-only, unusable and unrated-closed leave it unchanged). */
  notPassedStreak: number;
  /** Attempt captured and waiting for the parent's rating. */
  pending: CapturedAttempt | null;
  hint: { primary: HintReason; reasons: HintReason[] } | null;
  /** In `stepBack`: the easier item the flow moves to next. */
  stepBackTo: string | null;
  lastJudgement: Judgement | null;
  /** Set in `done`. */
  outcome: "passed" | "valuesOnly" | "skipped" | null;
}

export type FlowEffect = { type: "record"; record: AttemptRecord } | { type: "alert"; alert: ClinicianAlert };

export interface StepResult {
  state: WordFlowState;
  effects: FlowEffect[];
  /** The event did not belong to the current phase; state is returned unchanged (same object). */
  ignored: boolean;
}

const configOf = (ctx: FlowContext): FlowConfig => {
  const c = { ...DEFAULT_FLOW_CONFIG, ...ctx.config };
  return { ...c, stepBackAfter: Math.max(1, Math.floor(c.stepBackAfter)) };
};

const iso = (ms: number): string => new Date(ms).toISOString();

function enterItem(item: LessonItemRef, ctx: FlowContext): Pick<WordFlowState, "phase" | "item" | "example" | "attemptNo" | "pending" | "hint" | "stepBackTo" | "lastJudgement"> {
  return {
    phase: "modelDemo",
    item,
    example: ctx.example ? ctx.example(item.word, ctx.childId) : null,
    attemptNo: 0,
    pending: null,
    hint: null,
    stepBackTo: null,
    lastJudgement: null,
  };
}

/** Start the flow for one item. `initialStreak` = not-yets carried over from earlier sessions (see trailingNotPassed). */
export function startWordFlow(itemId: string, ctx: FlowContext, opts: { initialStreak?: number } = {}): WordFlowState {
  const item = ctx.item(itemId);
  if (!item) throw new Error(`unknown lesson item: ${itemId}`);
  return {
    ...enterItem(item, ctx),
    startItemId: item.id,
    notPassedStreak: Math.max(0, Math.floor(opts.initialStreak ?? 0)),
    outcome: null,
  };
}

interface RecordParts {
  attempt: CapturedAttempt;
  evidence: WordEvidence;
  j: Judgement;
  at: number;
  attemptNo: number;
  hint: HintReason | null;
  stepBack: boolean;
  streakAfter: number;
  closedBy: AttemptRecord["closedBy"];
}

function buildRecord(state: WordFlowState, ctx: FlowContext, p: RecordParts): AttemptRecord {
  const { attempt, evidence, j } = p;
  const v = attempt.values;
  const heard = evidence.heardAs && evidence.heardAs.trim() ? evidence.heardAs.trim() : null;
  const record: AttemptRecord = {
    id: `${ctx.childId}|${state.item.id}|${attempt.startedAt}|${p.attemptNo}`,
    childId: ctx.childId,
    deviceId: ctx.deviceId,
    source: ctx.source,
    itemId: state.item.id,
    word: state.item.word,
    attemptNo: p.attemptNo,
    seq: attempt.seq ? { ...attempt.seq } : null,
    nasalance: v.nasalance !== null && Number.isFinite(v.nasalance) ? v.nasalance : null,
    levels: { ...v.levels },
    loudEnough: v.loudEnough,
    threshold: { ...state.item.threshold },
    rating: evidence.rating,
    heardAs: heard,
    pass: {
      values: j.valuesOk,
      word: j.wordLike,
      full: j.outcome === "pass",
      valuesOnly: j.outcome === "valuesOnly",
      clusterDropped: j.clusterDropped,
      airflowChecked: j.airflowChecked,
    },
    outcome: j.outcome,
    reasons: [...j.reasons],
    cueShown: { liveVisual: attempt.liveVisual, hint: p.hint },
    stepBack: p.stepBack,
    streakAfter: p.streakAfter,
    closedBy: p.closedBy,
    exampleKind: state.example ? state.example.kind : null,
    startedAt: iso(attempt.startedAt), // made finite when the attempt entered the flow
    endedAt: iso(attempt.endedAt),
    ratedAt: evidence.rating !== null ? iso(p.at) : null,
    audioRef: attempt.audioRef,
  };
  // Present only with a sensor: "undefined when no sensor" must not look like a measured zero.
  if (v.airflow !== undefined && Number.isFinite(v.airflow)) record.airflow = v.airflow;
  return record;
}

/** Record the waiting attempt without a rating (word skipped, or the child spoke again). Never counted. */
function closeUnrated(state: WordFlowState, ctx: FlowContext, at: number, closedBy: "skip" | "newAttempt"): FlowEffect[] {
  if (!state.pending) return [];
  const evidence: WordEvidence = { rating: null };
  const j = judgeAttempt(state.item, state.pending.values, evidence);
  const record = buildRecord(state, ctx, {
    attempt: state.pending,
    evidence,
    j,
    at,
    attemptNo: state.attemptNo + 1,
    hint: null,
    stepBack: false,
    streakAfter: state.notPassedStreak,
    closedBy,
  });
  return [{ type: "record", record }];
}

/** Judge the captured attempt and move on (unusable / pass / values-only / not yet / step back). */
function judge(state: WordFlowState, attempt: CapturedAttempt, evidence: WordEvidence, at: number, ctx: FlowContext): StepResult {
  const cfg = configOf(ctx);
  const j = judgeAttempt(state.item, attempt.values, evidence);
  const attemptNo = state.attemptNo + 1;
  const base = { ...state, pending: null, attemptNo, lastJudgement: j };
  const parts = { attempt, evidence, j, at, attemptNo, closedBy: "judged" as const };
  const one = (s: WordFlowState, record: AttemptRecord, alert?: ClinicianAlert): StepResult => ({
    state: s,
    effects: alert ? [{ type: "record", record }, { type: "alert", alert }] : [{ type: "record", record }],
    ignored: false,
  });

  if (j.outcome === "unusable") {
    // Not speech we can judge (too quiet, clipped, lost): a cue and another go, never counted against the child.
    const hint = { primary: j.reasons[0], reasons: j.reasons };
    const record = buildRecord(state, ctx, { ...parts, hint: hint.primary, stepBack: false, streakAfter: state.notPassedStreak });
    return one({ ...base, phase: "hint", hint }, record);
  }
  if (j.outcome === "pass") {
    const record = buildRecord(state, ctx, { ...parts, hint: null, stepBack: false, streakAfter: 0 });
    return one({ ...base, phase: "celebrate", notPassedStreak: 0, hint: null }, record);
  }
  if (j.outcome === "valuesOnly") {
    const record = buildRecord(state, ctx, { ...parts, hint: null, stepBack: false, streakAfter: state.notPassedStreak });
    return one({ ...base, phase: "valuesOnlyAck", hint: null }, record);
  }

  const streak = state.notPassedStreak + 1;
  const hint = { primary: j.reasons[0] ?? HINT_PRIORITY[0], reasons: j.reasons };
  if (streak < cfg.stepBackAfter) {
    const record = buildRecord(state, ctx, { ...parts, hint: hint.primary, stepBack: false, streakAfter: streak });
    return one({ ...base, phase: "hint", notPassedStreak: streak, hint }, record);
  }

  // Step back: alert the therapist either way; move only if the word bank has a different, known easier item.
  const toId = ctx.easierItem(state.item.id);
  const to = toId !== null && toId !== state.item.id ? ctx.item(toId) : undefined;
  const alert: ClinicianAlert = {
    kind: "stepBack",
    childId: ctx.childId,
    source: ctx.source,
    itemId: state.item.id,
    toItemId: to ? to.id : null,
    reason: "notPassedInARow",
    streak,
    at: iso(at),
  };
  if (to) {
    const record = buildRecord(state, ctx, { ...parts, hint: null, stepBack: true, streakAfter: 0 });
    return one({ ...base, phase: "stepBack", notPassedStreak: 0, hint: null, stepBackTo: to.id }, record, alert);
  }
  // No easier item: keep the normal hint → replay → retry loop (never a lock); the therapist has been told and the
  // count starts again (streakAfter 0 on the record, so the next session does not alert at once).
  const record = buildRecord(state, ctx, { ...parts, hint: hint.primary, stepBack: false, streakAfter: 0 });
  return one({ ...base, phase: "hint", notPassedStreak: 0, hint }, record, alert);
}

/** The reducer. `at` = epoch ms of the event (from the driver's injected clock). */
export function stepWordFlow(state: WordFlowState, event: FlowEvent, at: number, ctx: FlowContext): StepResult {
  const unchanged: StepResult = { state, effects: [], ignored: true };
  if (!ACCEPTED_EVENTS[state.phase].includes(event.type)) return unchanged;
  const move = (patch: Partial<WordFlowState>): StepResult => ({ state: { ...state, ...patch }, effects: [], ignored: false });

  switch (event.type) {
    case "skip": {
      // An attempt already made is still data for the therapist: record it unrated, not counted, no alert.
      const effects = state.phase === "awaitRating" ? closeUnrated(state, ctx, at, "skip") : [];
      return { state: { ...state, phase: "done", outcome: "skipped", pending: null, hint: null, stepBackTo: null }, effects, ignored: false };
    }
    case "demoDone":
      return move({ phase: "childTurn" });
    case "silence":
      return move({ phase: "modelReplay" });
    case "attempt": {
      // Broken capture times fall back to when the attempt reached the flow (records must always carry a time).
      const a = event.attempt;
      const startedAt = Number.isFinite(a.startedAt) ? a.startedAt : at;
      const attempt: CapturedAttempt = { ...a, startedAt, endedAt: Number.isFinite(a.endedAt) ? a.endedAt : startedAt };
      let s = state;
      let closed: FlowEffect[] = [];
      if (state.phase === "awaitRating" && state.pending) {
        closed = closeUnrated(state, ctx, at, "newAttempt");
        s = { ...state, pending: null, attemptNo: state.attemptNo + 1 };
      }
      // An unusable signal is not something to rate; parent-absent mode never waits for a rating.
      const r =
        configOf(ctx).parentRating === "absent" || unusableReason(attempt.values) !== null
          ? judge(s, attempt, { rating: null }, at, ctx)
          : { state: { ...s, phase: "awaitRating" as const, pending: attempt }, effects: [], ignored: false };
      return { ...r, effects: [...closed, ...r.effects] };
    }
    case "rate":
      return state.pending ? judge(state, state.pending, { rating: event.rating, heardAs: event.heardAs ?? null }, at, ctx) : move({ phase: "childTurn" });
    case "noRating":
      return state.pending ? judge(state, state.pending, { rating: null }, at, ctx) : move({ phase: "childTurn" });
    case "hintDone":
      return move({ phase: "modelReplay" });
    case "replayDone":
      return move({ phase: "childTurn", hint: null });
    case "celebrateDone":
      return move({ phase: "done", outcome: "passed" });
    case "ackDone":
      return move({ phase: "done", outcome: "valuesOnly" });
    case "stepBackDone": {
      const to = state.stepBackTo ? ctx.item(state.stepBackTo) : undefined;
      if (!to) return move({ phase: "modelReplay", stepBackTo: null }); // item vanished: keep practising this one
      return { state: { ...state, ...enterItem(to, ctx), notPassedStreak: 0 }, effects: [], ignored: false };
    }
  }
}

/**
 * Not-passed streak of an item to carry into a new session (startWordFlow's initialStreak): the `streakAfter` of the
 * item's latest record. That value is already 0 after a pass, a step-back or an alert reset, and unchanged by
 * values-only, unusable and unrated-closed attempts. Pass `source` to keep mock (demo) and device data apart.
 */
export function trailingNotPassed(
  records: readonly Pick<AttemptRecord, "itemId" | "startedAt" | "attemptNo" | "streakAfter" | "source">[],
  itemId: string,
  source?: DataSource,
): number {
  const time = (s: string) => {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : 0;
  };
  let latest: (typeof records)[number] | null = null;
  for (const r of records) {
    if (r.itemId !== itemId || (source !== undefined && r.source !== source)) continue;
    if (!latest || time(r.startedAt) > time(latest.startedAt) || (time(r.startedAt) === time(latest.startedAt) && r.attemptNo > latest.attemptNo)) latest = r;
  }
  return latest ? Math.max(0, Math.floor(latest.streakAfter)) : 0;
}

export interface WordFlowDeps extends FlowContext {
  /** Injected clock (epoch ms). */
  now(): number;
  sink: AttemptSink;
  alerts: AlertSink;
  /** Storage failed (sync throw or rejected promise). The flow has already moved on. */
  onSinkError?(error: unknown, effect: FlowEffect): void;
}

export interface WordFlow {
  readonly state: WordFlowState;
  /** Apply one event now; returns the new state. Records and alerts go to the sinks. */
  send(event: FlowEvent): WordFlowState;
}

/** Driver: stamps events with the injected clock and hands effects to the injected sinks without ever blocking on them. */
export function createWordFlow(itemId: string, deps: WordFlowDeps, opts: { initialStreak?: number } = {}): WordFlow {
  let state = startWordFlow(itemId, deps, opts);
  const report = (error: unknown, effect: FlowEffect) => deps.onSinkError?.(error, effect);
  const dispatch = (effect: FlowEffect) => {
    try {
      const r = effect.type === "record" ? deps.sink.write(effect.record) : deps.alerts.alert(effect.alert);
      if (r && typeof (r as Promise<void>).then === "function") (r as Promise<void>).then(undefined, (e: unknown) => report(e, effect));
    } catch (e) {
      report(e, effect);
    }
  };
  return {
    get state() {
      return state;
    },
    send(event) {
      const r = stepWordFlow(state, event, deps.now(), deps);
      state = r.state;
      r.effects.forEach(dispatch);
      return state;
    },
  };
}
