import { SpeechSegmenter, type SegmenterOptions } from "../../logic/segmenter";
import type { SignalFrame } from "../../signal/SignalProcessor";
import type { UtteranceValues } from "../flow/types";
import type { CapturedAttempt } from "../flow/wordFlow";

/**
 * Turns the live signal into one CapturedAttempt per utterance for the lesson flow.
 *
 * - Utterance timing and the nasalance mean come from the games' SpeechSegmenter (voiced packets only, device tail
 *   and quiet packets left out). Blips shorter than minSegmentMs and utterances cut by a lost link are dropped:
 *   they never reach the flow, so they are never judged or counted.
 * - loudEnough: at least one packet passed the quiet filter (basis "packets"). A whole attempt below it is still
 *   handed over as not loud enough, so the flow can show the "louder" cue without judging it.
 * - clipped: more than maxClipShare of the voiced frames overloaded.
 * - airflow stays undefined: no airflow value reaches the web yet (never 0 for "no data").
 */
export const CAPTURE_DEFAULTS = { maxClipShare: 0.2 } as const;

export type CaptureEvent =
  | { kind: "start" }
  | { kind: "attempt"; attempt: CapturedAttempt }
  | { kind: "dropped"; reason: "too-short" | "invalid" };

export class UtteranceCapture {
  private readonly seg: SpeechSegmenter;
  private startedAt = 0;
  private voiced = 0;
  private clipped = 0;
  private oralSum = 0;
  private oralN = 0;
  private nasalSum = 0;
  private nasalN = 0;
  private seqFirst: number | null = null;
  private seqLast: number | null = null;
  private readonly cfg: { maxClipShare: number };

  constructor(opts: Partial<SegmenterOptions> = {}, cfg: { maxClipShare: number } = CAPTURE_DEFAULTS) {
    this.seg = new SpeechSegmenter(opts);
    this.cfg = cfg;
  }

  /** An utterance is open (the child is speaking or just stopped). */
  get speaking(): boolean {
    return this.seg.isActive();
  }

  /** Drop the open utterance without handing it over (pause, phase change, the buddy starts talking). */
  reset(): void {
    this.seg.reset();
    this.clear();
  }

  /**
   * Feed one frame. `now` = the frame clock the segmenter times with; `epoch` = wall clock for the record;
   * `liveVisual` = the live picture was on screen during this turn.
   */
  push(frame: SignalFrame, now: number, epoch: number, liveVisual: boolean): CaptureEvent | null {
    const ev = this.seg.update(frame, now);
    if (ev?.type === "start") {
      this.clear();
      this.startedAt = epoch;
    }
    if (this.seg.isActive() && frame.speaking) this.observe(frame);
    if (!ev) return null;
    if (ev.type === "start") return { kind: "start" };
    if (ev.type === "discard") {
      this.clear();
      return { kind: "dropped", reason: ev.reason };
    }
    const { stats } = ev;
    const values: UtteranceValues = {
      nasalance: Number.isFinite(stats.meanNasal) ? stats.meanNasal : null,
      levels: { oralDb: this.oralN > 0 ? this.oralSum / this.oralN : null, nasalDb: this.nasalN > 0 ? this.nasalSum / this.nasalN : null },
      loudEnough: stats.basis !== "all-voiced",
      ...(this.voiced > 0 && this.clipped / this.voiced > this.cfg.maxClipShare ? { clipped: true } : {}),
    };
    const attempt: CapturedAttempt = {
      values,
      startedAt: this.startedAt,
      endedAt: epoch,
      seq: this.seqFirst !== null && this.seqLast !== null ? { first: this.seqFirst, last: this.seqLast } : null,
      audioRef: null,
      liveVisual,
    };
    this.clear();
    return { kind: "attempt", attempt };
  }

  private observe(frame: SignalFrame): void {
    this.voiced += 1;
    const q = frame.quality;
    if (q.clip) this.clipped += 1;
    if (q.oralDb !== null) {
      this.oralSum += q.oralDb;
      this.oralN += 1;
    }
    if (q.nasalDb !== null) {
      this.nasalSum += q.nasalDb;
      this.nasalN += 1;
    }
    for (const s of frame.samples ?? []) {
      if (typeof s.seq !== "number") continue;
      if (this.seqFirst === null) this.seqFirst = s.seq;
      this.seqLast = s.seq;
    }
  }

  private clear(): void {
    this.voiced = 0;
    this.clipped = 0;
    this.oralSum = 0;
    this.oralN = 0;
    this.nasalSum = 0;
    this.nasalN = 0;
    this.seqFirst = null;
    this.seqLast = null;
  }
}
