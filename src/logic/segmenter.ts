import { frameQuality, QUALITY_DEFAULTS } from "../signal/quality";
import type { SignalFrame } from "../signal/SignalProcessor";
import type { SignalSample } from "../signal/types";

/**
 * แบ่ง “ช่วงเสียง” จาก speechDetected เท่านั้น — เป็นพฤติกรรมเกมต้นแบบ
 * ไม่ใช่อัลกอริทึมตรวจพยางค์ และไม่รู้ว่าเด็กพูดคำอะไร
 * จังหวะเริ่ม/จบของช่วงยังดูตามเฟรมเหมือนเดิม แต่ค่าเฉลี่ยคิดจากทุก packet ของอุปกรณ์ครั้งละหนึ่งครั้ง
 * โดยตัดช่วงค้างท้ายเสียง (hangover ของเฟิร์มแวร์) และ packet ที่เบากว่าระดับเงียบออก — ช่วงเงียบจึงไม่ดึงค่าเข้าหา 50%
 */
export interface SegmenterOptions {
  /** Silence needed before a segment is considered finished. */
  hangoverMs: number;
  /** Shorter voiced blips are ignored (not scored). */
  minSegmentMs: number;
  /**
   * The device keeps speechDetected on this long after the voice stops (firmware nasal_dsp.h GateConfig.hangoverMs):
   * the last packets of every voiced stretch are room noise, so they stay out of the mean. 0 = keep them.
   */
  deviceTailMs: number;
  /** Packets whose louder channel is below this (dBFS) stay out of the mean. null = no level filter. */
  quietDb: number | null;
}

export const SEGMENTER_DEFAULTS: SegmenterOptions = {
  hangoverMs: 180,
  minSegmentMs: 150,
  deviceTailMs: 150,
  quietDb: QUALITY_DEFAULTS.quietDb,
};

/**
 * What meanNasal was averaged over:
 * - "packets": voiced packets minus the device tail and quiet packets (the normal case)
 * - "all-voiced": no packet passed those filters (a whole attempt too quiet, which games flag anyway), so every voiced packet
 * - "frames": no device packets reached the segmenter (frames built by hand) — one raw value per frame, as before
 */
export type MeanBasis = "packets" | "all-voiced" | "frames";

export interface SegmentStats {
  durationMs: number;
  meanNasal: number;
  /** Voiced frames in the segment (segment timing). */
  frames: number;
  /** Device packets averaged into meanNasal (0 when basis = "frames"). */
  samples: number;
  basis: MeanBasis;
}

export type SegmentEvent =
  | { type: "start" }
  | { type: "end"; stats: SegmentStats }
  | { type: "discard"; reason: "too-short" | "invalid" };

interface Pending {
  nasal: number;
  t: number;
  deviceMs: number | undefined;
  loud: boolean;
}

/** Time between two packets: the device clock when both carry it (uint32 ms, wraps), else receipt time. */
function elapsedMs(a: Pending, b: Pending): number {
  if (a.deviceMs !== undefined && b.deviceMs !== undefined) return (b.deviceMs - a.deviceMs) >>> 0;
  return b.t - a.t;
}

export class SpeechSegmenter {
  private active = false;
  private startAt = 0;
  private lastVoicedAt = 0;
  private frames = 0;
  private frameSum = 0;
  /** Packets that count: voiced, out of the tail, loud enough. */
  private sum = 0;
  private n = 0;
  /** Every voiced packet (fallback when none passes). */
  private allSum = 0;
  private allN = 0;
  /** Voiced packets of the current stretch that may still turn out to be its device tail. */
  private pending: Pending[] = [];
  private hangoverMs: number;
  private minSegmentMs: number;
  private tailMs: number;
  private quietDb: number | null;

  constructor(opts: Partial<SegmenterOptions> = {}) {
    this.hangoverMs = opts.hangoverMs ?? SEGMENTER_DEFAULTS.hangoverMs;
    this.minSegmentMs = opts.minSegmentMs ?? SEGMENTER_DEFAULTS.minSegmentMs;
    this.tailMs = Math.max(0, opts.deviceTailMs ?? SEGMENTER_DEFAULTS.deviceTailMs);
    this.quietDb = opts.quietDb === undefined ? SEGMENTER_DEFAULTS.quietDb : opts.quietDb;
  }

  isActive(): boolean {
    return this.active;
  }

  /** Abort the open segment without scoring it (pause / restart / data loss). */
  reset(): void {
    this.active = false;
    this.frames = 0;
    this.frameSum = 0;
    this.sum = 0;
    this.n = 0;
    this.allSum = 0;
    this.allN = 0;
    this.pending = [];
  }

  /**
   * Close the open segment now and score what was said so far — used when the goal is reached
   * mid-utterance (door opens, balloon hold completes) so the attempt that reached it is counted.
   * The child is still speaking then, so the newest packets are speech, not a device tail: they count.
   */
  flush(): SegmentEvent | null {
    if (!this.active) return null;
    for (const p of this.pending) this.commit(p);
    this.pending = [];
    return this.close();
  }

  update(frame: SignalFrame, now: number): SegmentEvent | null {
    if (!frame.valid) {
      if (this.active) {
        this.reset();
        return { type: "discard", reason: "invalid" };
      }
      return null;
    }

    if (frame.speaking && frame.nasalRaw !== null) {
      let ev: SegmentEvent | null = null;
      if (!this.active) {
        this.reset();
        this.active = true;
        this.startAt = now;
        ev = { type: "start" };
      }
      this.take(frame);
      this.frameSum += frame.nasalRaw;
      this.frames += 1;
      this.lastVoicedAt = now;
      return ev;
    }

    // Packets that arrive while the frame already shows silence still belong to the open segment (and end its stretch).
    if (this.active) this.take(frame);
    if (this.active && now - this.lastVoicedAt >= this.hangoverMs) return this.close();
    return null;
  }

  private take(frame: SignalFrame): void {
    if (!frame.samples) return;
    for (const s of frame.samples) this.feed(s);
  }

  private feed(s: SignalSample): void {
    if (!s.speechDetected) {
      // The device ended the voiced stretch: its last `tailMs` were the hangover, not the child.
      this.pending = [];
      return;
    }
    if (!Number.isFinite(s.nasalPercent) || s.nasalPercent < 0 || s.nasalPercent > 100) return;
    const q = frameQuality(s);
    if (q.known && q.channels !== "ok") return; // a dead mic reads 0% / 100%: never a measurement
    this.allSum += s.nasalPercent;
    this.allN += 1;
    const loud = this.quietDb === null || !q.known || (q.levelDb !== null && q.levelDb >= this.quietDb);
    const p: Pending = { nasal: s.nasalPercent, t: s.t, deviceMs: s.deviceMs, loud };
    this.pending.push(p);
    // A packet is out of the tail once the stretch has gone on `tailMs` past it.
    while (this.pending.length > 0 && elapsedMs(this.pending[0], p) >= this.tailMs) {
      this.commit(this.pending.shift() as Pending);
    }
  }

  private commit(p: Pending): void {
    if (!p.loud) return;
    this.sum += p.nasal;
    this.n += 1;
  }

  private close(): SegmentEvent {
    const durationMs = this.lastVoicedAt - this.startAt;
    const frames = this.frames;
    let stats: SegmentStats;
    if (this.n > 0) stats = { durationMs, meanNasal: this.sum / this.n, frames, samples: this.n, basis: "packets" };
    else if (this.allN > 0) stats = { durationMs, meanNasal: this.allSum / this.allN, frames, samples: this.allN, basis: "all-voiced" };
    else stats = { durationMs, meanNasal: frames > 0 ? this.frameSum / frames : 0, frames, samples: 0, basis: "frames" };
    this.reset();
    if (frames === 0 || durationMs < this.minSegmentMs) return { type: "discard", reason: "too-short" };
    return { type: "end", stats };
  }
}
