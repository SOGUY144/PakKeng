import type { SampleBatch, SignalSample, SignalSource } from "./types";

/**
 * ทุก packet ต้องถูกนับ: เกมวาดจอตามรอบ requestAnimationFrame (30–120 fps) แต่อุปกรณ์ส่ง 40 ครั้งต่อวินาที
 * ถ้าอ่านแค่ latest() ทีละเฟรม ที่ 30 fps จะหายราว 1 ใน 4 และที่ fps ต่ำบาง packet ถูกนับซ้ำ
 * แหล่งสัญญาณจึงเก็บทุกค่าที่ได้รับไว้ในวงแหวนนี้ แล้วผู้อ่านแต่ละรายดึง "ค่าใหม่ทั้งหมดตั้งแต่ครั้งก่อน" ทุกเฟรม
 */

/** About 6 s at 40 Hz: a game never falls that far behind, except while paused (and then the backlog is skipped). */
export const SAMPLE_RING_SIZE = 256;

/** Fixed-size ring of received samples, numbered in arrival order so each reader can take every sample exactly once. */
export class SampleRing {
  readonly capacity: number;
  private buf: (SignalSample | undefined)[];
  /** Number given to the next sample (= samples pushed so far). */
  private head = 0;
  /** First number still readable after clear(). */
  private floor = 0;

  constructor(capacity = SAMPLE_RING_SIZE) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.buf = new Array<SignalSample | undefined>(this.capacity);
  }

  push(s: SignalSample): void {
    this.buf[this.head % this.capacity] = s;
    this.head += 1;
  }

  /** Forget everything unread (the link dropped: nothing from before a drop may be read after it). */
  clear(): void {
    this.floor = this.head;
    this.buf.fill(undefined);
  }

  /** Samples numbered `cursor` or later, oldest first. `Infinity` (or any cursor past the end) = from now on. */
  since(cursor: number): SampleBatch {
    const head = this.head;
    const want = Number.isNaN(cursor) ? 0 : Math.min(Math.max(cursor, 0), head);
    const overwritten = head - this.capacity;
    const from = Math.max(want, this.floor, overwritten);
    const missed = Math.max(0, overwritten - Math.max(want, this.floor));
    const samples: SignalSample[] = [];
    for (let i = from; i < head; i++) {
      const s = this.buf[i % this.capacity];
      if (s) samples.push(s);
    }
    return { samples, next: head, missed };
  }
}

/**
 * One consumer's place in a source's stream (one per game loop). Each call returns the samples that arrived since
 * the previous call, so a 40 Hz stream read at 30, 60 or 120 fps — or after a stall — counts every packet once.
 */
export class SampleReader {
  private src: SignalSource | null = null;
  private cursor = 0;
  private lastSeen: SignalSample | null = null;
  /** Samples this reader lost because it fell more than a ring behind (should stay 0 while a game runs). */
  missed = 0;

  read(src: SignalSource): SignalSample[] {
    if (src !== this.src) {
      // A new game, a resume or a source switch starts from now: older samples are not this game's.
      this.src = src;
      this.lastSeen = src.latest();
      this.cursor = src.samplesSince ? src.samplesSince(Infinity).next : 0;
      return [];
    }
    if (src.samplesSince) {
      const b = src.samplesSince(this.cursor);
      this.cursor = b.next;
      this.missed += b.missed;
      return b.samples;
    }
    // Sources without a ring: the newest sample, never the same one twice (may skip packets at low frame rates).
    const s = src.latest();
    if (s === null || s === this.lastSeen) {
      this.lastSeen = s;
      return [];
    }
    this.lastSeen = s;
    return [s];
  }

  /** Skip whatever is waiting: the next read starts from now (pause, restart). */
  reset(): void {
    this.src = null;
  }
}
