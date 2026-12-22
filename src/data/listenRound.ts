import { roundId } from "./rounds";
import type { Child, Session, SignalKind } from "./schema";
import { addSession } from "./store";

/**
 * "ฟังแล้วแตะ" (decision 9): the round played when the daily check cannot vouch for the device today.
 * It is a practice day (a saved round of that day) and nothing else: no tries, no values, no stars. This is the only
 * place that builds such a round, so a listening round can never carry something that looks like a measurement.
 */
export interface ListenRoundInput {
  child: Child;
  /** The signal source the app was on. Kept so demo play never counts as a practice day of the real device. */
  source: SignalKind;
  startedAt: string;
  practiceMs: number;
  endedEarly: boolean;
}

export function buildListenRound(i: ListenRoundInput): Session {
  return {
    id: roundId("listen", i.startedAt),
    childId: i.child.id,
    source: i.source,
    startedAt: i.startedAt,
    durationSec: Math.round(i.practiceMs / 1000),
    game: "listen",
    measured: false,
    rounds: 1,
    // the words were heard, not spoken: this field means spoken words everywhere else
    words: [],
    level: i.child.plan.level,
    oralThreshold: i.child.plan.oralThreshold,
    gateThreshold: i.child.plan.gateThreshold,
    attempts: 0,
    passed: 0,
    usableAttempts: 0,
    meanNasalOral: null,
    gate: null,
    balloon: null,
    frog: null,
    choice: null,
    stars: 0,
    endedEarly: i.endedEarly,
    // no device measured this round
    deviceId: null,
    fw: null,
  };
}

export function saveListenRound(i: ListenRoundInput): Session {
  const s = buildListenRound(i);
  addSession(s);
  return s;
}

/** False only for rounds that measured nothing: they count as practice days, never in a value or a judgement. */
export function isMeasured(s: Pick<Session, "measured">): boolean {
  return s.measured !== false;
}
