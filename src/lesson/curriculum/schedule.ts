/**
 * Practice schedule rules (brief 4.7):
 * - the daily goal is a NUMBER OF SPOKEN ATTEMPTS set by the therapist — not stars, not minutes;
 * - the reward comes only after a full set, and nothing animates between attempts;
 * - visual cues fade on a schedule the therapist sets: every attempt → 50% → summary every 5 → none.
 *
 * "Spoken attempt" = a detected speech attempt with usable signal (the same thing as Session.usableAttempts in
 * src/data/schema.ts): silence, clipping or a lost device never count, and never count against the child.
 * All limits and defaults are PROTOTYPE values for the therapist to review.
 */

export interface DailyGoal {
  spokenAttempts: number;
}

export const DAILY_GOAL_LIMITS = { min: 5, max: 200, default: 30 } as const;
export const DEFAULT_DAILY_GOAL: DailyGoal = { spokenAttempts: DAILY_GOAL_LIMITS.default };

export const SET_SIZE_LIMITS = { min: 3, max: 20, default: 5 } as const;

/** Reward after a full set; no animation between attempts. Constants on purpose: they are rules, not settings. */
export const SET_RULES = { rewardAfterSet: true, animationBetweenAttempts: false } as const;

function wholeIn(raw: string, min: number, max: number): number | null {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Validates the therapist's daily goal (dashboard input). */
export function validateDailyGoal(raw: string): { ok: true; goal: DailyGoal } | { ok: false; error: string } {
  const { min, max } = DAILY_GOAL_LIMITS;
  const n = wholeIn(raw, min, max);
  return n === null ? { ok: false, error: `ใส่จำนวนเต็ม ${min}–${max} ครั้งต่อวัน` } : { ok: true, goal: { spokenAttempts: n } };
}

/** Validates the therapist's set size (attempts per set before the reward). */
export function validateSetSize(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const { min, max } = SET_SIZE_LIMITS;
  const n = wholeIn(raw, min, max);
  return n === null ? { ok: false, error: `ใส่จำนวนเต็ม ${min}–${max} ครั้งต่อชุด` } : { ok: true, value: n };
}

export interface DailyProgress {
  done: number;
  goal: number;
  remaining: number;
  complete: boolean;
  /** 0..1, capped at 1. */
  fraction: number;
}

/** Today's progress. Going past the goal is fine (fraction stays 1); nothing is ever taken away. */
export function dailyProgress(spokenAttemptsToday: number, goal: DailyGoal): DailyProgress {
  const done = Math.max(0, Math.floor(spokenAttemptsToday));
  const g = Math.max(1, Math.floor(goal.spokenAttempts));
  return { done, goal: g, remaining: Math.max(0, g - done), complete: done >= g, fraction: Math.min(1, done / g) };
}

// ---------------------------------------------------------------------------------------------------------------
// Cue fading

/** every = live picture each attempt; half = every other attempt; summary5 = only a summary after each 5; none. */
export type CueMode = "every" | "half" | "summary5" | "none";

export const CUE_FADE_ORDER: readonly CueMode[] = ["every", "half", "summary5", "none"];

export const CUE_MODE_LABEL: Readonly<Record<CueMode, string>> = {
  every: "ภาพช่วยทุกครั้ง",
  half: "ภาพช่วยครึ่งหนึ่ง (เว้นครั้ง)",
  summary5: "สรุปทุก 5 ครั้ง",
  none: "ไม่มีภาพช่วย",
};

export const SUMMARY_EVERY = 5;

export interface AttemptCue {
  /** Show the live picture (the airflow/nasal picture moving with the signal) on this attempt. */
  liveFeedback: boolean;
  /** After this attempt, show a summary of attempts [from, from + count). */
  summary: { from: number; count: number } | null;
}

/**
 * The cue for attempt `index` (0-based, counted over the session). Deterministic — no randomness — so the therapist's
 * "50%" is exactly every other attempt, starting with a cue on the first.
 */
export function cueForAttempt(mode: CueMode, index: number, opts: { isLast?: boolean } = {}): AttemptCue {
  const i = Math.max(0, Math.floor(index));
  switch (mode) {
    case "every":
      return { liveFeedback: true, summary: null };
    case "half":
      return { liveFeedback: i % 2 === 0, summary: null };
    case "summary5": {
      if ((i + 1) % SUMMARY_EVERY === 0) return { liveFeedback: false, summary: { from: i + 1 - SUMMARY_EVERY, count: SUMMARY_EVERY } };
      if (opts.isLast) {
        const from = i - (i % SUMMARY_EVERY);
        return { liveFeedback: false, summary: { from, count: i - from + 1 } };
      }
      return { liveFeedback: false, summary: null };
    }
    case "none":
      return { liveFeedback: false, summary: null };
  }
}

/** One step toward fewer cues (the therapist's "ลดภาพช่วย"). */
export function fadeCue(mode: CueMode): CueMode {
  const i = CUE_FADE_ORDER.indexOf(mode);
  return CUE_FADE_ORDER[Math.min(CUE_FADE_ORDER.length - 1, i + 1)];
}

/** One step back toward more cues. */
export function restoreCue(mode: CueMode): CueMode {
  const i = CUE_FADE_ORDER.indexOf(mode);
  return CUE_FADE_ORDER[Math.max(0, i - 1)];
}

// ---------------------------------------------------------------------------------------------------------------
// One set of attempts

export interface SetStep extends AttemptCue {
  /** Attempt index in the session. */
  index: number;
  /** 0-based position in this set. */
  inSet: number;
  /** True only on the last attempt of the set (SET_RULES.rewardAfterSet). */
  reward: boolean;
  /** Always false (SET_RULES.animationBetweenAttempts). */
  animation: false;
}

export interface SetPlan {
  setSize: number;
  cueMode: CueMode;
  /** Spoken attempts already done in this session before this set (default 0). */
  startIndex?: number;
  /** This set is the last of the session (a partial summary is shown at its end). */
  endsSession?: boolean;
}

/** The full plan of one set: what to show after each attempt. Pure and deterministic. */
export function planSet(plan: SetPlan): SetStep[] {
  const { setSize, cueMode } = plan;
  if (!Number.isInteger(setSize) || setSize < 1) throw new RangeError(`setSize must be a whole number ≥ 1 (got ${setSize})`);
  const start = Math.max(0, Math.floor(plan.startIndex ?? 0));
  return Array.from({ length: setSize }, (_, inSet) => {
    const index = start + inSet;
    const last = inSet === setSize - 1;
    return {
      index,
      inSet,
      ...cueForAttempt(cueMode, index, { isLast: last && plan.endsSession === true }),
      reward: SET_RULES.rewardAfterSet && last,
      animation: false as const,
    };
  });
}
