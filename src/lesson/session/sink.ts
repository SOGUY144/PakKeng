import type { DailyCheck, NewAttempt, SignalIssue } from "../../data/attempts/types";
import type { AttemptRecord, HintReason } from "../flow/types";

/**
 * The lesson flow's record (#6) → the attempt log's input (#8). The two were written side by side, so the names
 * differ: like/notLike ↔ same/different, mock ↔ demo. An unusable try keeps no nasalance (the log's rule) and
 * names its signal issue instead.
 */
const ISSUE: Partial<Record<HintReason, SignalIssue>> = { tooQuiet: "quiet", tooLoud: "loud", noSignal: "lost" };

export function toNewAttempt(r: AttemptRecord, opts: { lessonId?: string | null; fw?: string | null; dailyCheck?: DailyCheck } = {}): NewAttempt {
  const usable = r.outcome !== "unusable";
  const issue = usable ? null : (r.reasons.map((x) => ISSUE[x]).find((x) => x !== undefined) ?? "lost");
  return {
    childId: r.childId,
    device: { deviceId: r.deviceId, fw: opts.fw ?? null, kind: r.source === "mock" ? "demo" : "device" },
    lessonId: opts.lessonId ?? null,
    itemId: r.itemId,
    word: r.word,
    attemptNo: r.attemptNo,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    nasalance: usable ? r.nasalance : null,
    nasalDb: r.levels.nasalDb,
    oralDb: r.levels.oralDb,
    ...(r.airflow !== undefined ? { airflow: r.airflow } : {}),
    seq: r.seq,
    cueShown: r.cueShown.liveVisual,
    cueSchedule: "every",
    parentRating: r.rating === "like" ? "same" : r.rating === "notLike" ? "different" : null,
    pass: { usable, withinThreshold: usable ? r.pass.values : null, passed: r.pass.full },
    issue,
    probe: false,
    dailyCheck: opts.dailyCheck ?? null,
    audioRef: r.audioRef,
  };
}
