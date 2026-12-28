import type { DailyCheckOutcome, DailyCheckResult } from "../signal/calc/dailyCheck";
import { raiseDailyCheckFailed, type RaiseResult } from "./alerts";
import type { CheckCause, CheckFailure } from "./alerts/types";
import type { DailyCheck } from "./attempts/types";
import { isSameDay } from "./format";
import type { DailyCheckRecord, DemoDB, SignalKind } from "./schema";
import { saveDailyCheck } from "./store";

/**
 * What the pre-play check leaves behind, per child and per signal source (the latest one; a demo check never stands in
 * for a device check). Three uses: today's mic step on Home, the `daily_check` mark on every lesson try, and one note
 * for the clinician when the child had to be sent to the listening game. It never touches practice days.
 */
type ResultPart = Pick<DailyCheckResult, "outcome" | "detail" | "humPct" | "papaPct" | "separationPts" | "flagForClinician">;

const round1 = (v: number | undefined) => (v === undefined ? null : Math.round(v * 10) / 10);

export function dailyCheckRecord(r: ResultPart, on: { source: SignalKind; at: Date; deviceId: string | null }): DailyCheckRecord {
  return {
    at: on.at.toISOString(),
    source: on.source,
    deviceId: on.deviceId,
    outcome: r.outcome,
    detail: r.detail,
    humPct: round1(r.humPct),
    papaPct: round1(r.papaPct),
    separationPts: round1(r.separationPts),
    flagForClinician: r.flagForClinician,
  };
}

/** Keep the result of a finished check. Without a device nothing was checked, so an earlier result stands. */
export function recordDailyCheck(childId: string, r: DailyCheckRecord): void {
  if (r.outcome !== "noDevice") saveDailyCheck(childId, r);
}

const REASON: Record<Exclude<DailyCheckOutcome, "ok">, CheckFailure> = {
  refit: "not-separated",
  congested: "not-separated",
  tooQuiet: "too-quiet",
  noDevice: "no-signal",
  noisyRoom: "other",
};

const CAUSE: Partial<Record<string, CheckCause>> = { "channel-dead": "channel-dead", clipped: "clipped", "room-too-loud": "room-too-loud" };

/** The child goes to the listening game because of this result: one note per child, source and day. */
export function noteCheckGivenUp(childId: string, r: DailyCheckRecord): RaiseResult | null {
  if (r.outcome === "ok" || !r.flagForClinician) return null;
  // a dead or clipping mic also asks for a refit, but its values say nothing about separation
  const reason = r.detail === "channel-dead" || r.detail === "clipped" ? "other" : REASON[r.outcome];
  const cause = reason === "other" ? CAUSE[r.detail ?? ""] : undefined;
  return raiseDailyCheckFailed({ childId, source: r.source, at: r.at, deviceId: r.deviceId, reason, cause, humNasalance: r.humPct, papaNasalance: r.papaPct });
}

/**
 * One visit to the check screen. A result is saved once, under the source that was listening when it appeared: the
 * adult can switch between the demo and the real device while it is still on screen, and a demo result must never be
 * saved again as the device's.
 */
export class CheckLog {
  private readonly saved = new WeakMap<ResultPart, DailyCheckRecord>();

  finished(childId: string, r: ResultPart, on: { source: SignalKind; at: Date; deviceId: string | null }): void {
    if (this.saved.has(r)) return;
    const record = dailyCheckRecord(r, on);
    this.saved.set(r, record);
    recordDailyCheck(childId, record);
  }

  /** The child goes to the listening game because of this result. */
  givenUp(childId: string, r: ResultPart): void {
    const record = this.saved.get(r);
    if (record) noteCheckGivenUp(childId, record);
  }
}

/** The mark a lesson try carries: today's check of the same child and the same source. */
export function attemptDailyCheck(db: DemoDB, childId: string, source: SignalKind, now: Date): DailyCheck {
  const r = db.dailyChecks?.[childId]?.[source];
  if (!r || !isSameDay(new Date(r.at), now)) return "not-run";
  return r.flagForClinician ? "fail" : "pass";
}
