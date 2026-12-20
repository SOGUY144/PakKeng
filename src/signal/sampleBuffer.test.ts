import { describe, expect, it } from "vitest";
import { SampleReader, SampleRing } from "./sampleBuffer";
import type { ConnectionState, SampleBatch, SignalSample, SignalSource } from "./types";

const sample = (seq: number): SignalSample => ({ nasalPercent: 20, speechDetected: true, seq, t: seq * 25 });
const seqs = (list: SignalSample[]) => list.map((s) => s.seq);

/** A source with a ring, fed by hand. */
class RingSource implements SignalSource {
  readonly kind = "websocket" as const;
  ring = new SampleRing(8);
  last: SignalSample | null = null;
  push(s: SignalSample) {
    this.last = s;
    this.ring.push(s);
  }
  latest() {
    return this.last;
  }
  connection(): ConnectionState {
    return "connected";
  }
  subscribe() {
    return () => {};
  }
  start() {}
  stop() {}
  samplesSince(cursor: number): SampleBatch {
    return this.ring.since(cursor);
  }
}

/** A source written before samplesSince existed (e.g. another transport): only latest(). */
class LatestOnlySource implements SignalSource {
  readonly kind = "serial" as const;
  last: SignalSample | null = null;
  latest() {
    return this.last;
  }
  connection(): ConnectionState {
    return "connected";
  }
  subscribe() {
    return () => {};
  }
  start() {}
  stop() {}
}

describe("SampleRing", () => {
  it("hands out every sample once, oldest first", () => {
    const ring = new SampleRing(8);
    let cursor = ring.since(Infinity).next;
    ring.push(sample(0));
    ring.push(sample(1));
    let b = ring.since(cursor);
    expect(seqs(b.samples)).toEqual([0, 1]);
    cursor = b.next;
    expect(ring.since(cursor).samples).toEqual([]);
    ring.push(sample(2));
    b = ring.since(cursor);
    expect(seqs(b.samples)).toEqual([2]);
    expect(b.missed).toBe(0);
  });

  it("Infinity starts from now: nothing already in the ring is handed out", () => {
    const ring = new SampleRing(8);
    ring.push(sample(0));
    const b = ring.since(Infinity);
    expect(b.samples).toEqual([]);
    ring.push(sample(1));
    expect(seqs(ring.since(b.next).samples)).toEqual([1]);
  });

  it("a reader more than a ring behind gets the newest ring-full and is told how many it missed", () => {
    const ring = new SampleRing(4);
    const cursor = ring.since(Infinity).next;
    for (let i = 0; i < 10; i++) ring.push(sample(i));
    const b = ring.since(cursor);
    expect(seqs(b.samples)).toEqual([6, 7, 8, 9]);
    expect(b.missed).toBe(6);
  });

  it("clear() drops what is unread (a link drop) without counting it as missed", () => {
    const ring = new SampleRing(8);
    const cursor = ring.since(Infinity).next;
    ring.push(sample(0));
    ring.push(sample(1));
    ring.clear();
    ring.push(sample(2));
    const b = ring.since(cursor);
    expect(seqs(b.samples)).toEqual([2]);
    expect(b.missed).toBe(0);
  });
});

describe("SampleReader", () => {
  it("reads each new sample of a ring source exactly once", () => {
    const src = new RingSource();
    const reader = new SampleReader();
    src.push(sample(0)); // before the first read: history, not this game's
    expect(reader.read(src)).toEqual([]);
    src.push(sample(1));
    src.push(sample(2));
    expect(seqs(reader.read(src))).toEqual([1, 2]);
    expect(reader.read(src)).toEqual([]);
    src.push(sample(3));
    expect(seqs(reader.read(src))).toEqual([3]);
  });

  it("reset() skips the backlog (samples that came in while paused never count)", () => {
    const src = new RingSource();
    const reader = new SampleReader();
    reader.read(src);
    src.push(sample(0));
    reader.reset();
    expect(reader.read(src)).toEqual([]);
    src.push(sample(1));
    expect(seqs(reader.read(src))).toEqual([1]);
  });

  it("switching source starts at the new source's next sample", () => {
    const a = new RingSource();
    const b = new RingSource();
    const reader = new SampleReader();
    reader.read(a);
    a.push(sample(0));
    b.push(sample(100));
    expect(reader.read(b)).toEqual([]);
    b.push(sample(101));
    expect(seqs(reader.read(b))).toEqual([101]);
  });

  it("adds up what it missed", () => {
    const src = new RingSource();
    const reader = new SampleReader();
    reader.read(src);
    for (let i = 0; i < 11; i++) src.push(sample(i));
    expect(seqs(reader.read(src))).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(reader.missed).toBe(3);
  });

  it("a source without samplesSince is read through latest(), each sample object at most once", () => {
    const src = new LatestOnlySource();
    const reader = new SampleReader();
    src.last = sample(0);
    expect(reader.read(src)).toEqual([]); // already there before the first read
    expect(reader.read(src)).toEqual([]);
    src.last = sample(1);
    expect(seqs(reader.read(src))).toEqual([1]);
    expect(reader.read(src)).toEqual([]);
    src.last = null;
    expect(reader.read(src)).toEqual([]);
  });
});
