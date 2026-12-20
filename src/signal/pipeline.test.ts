import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockSignalSource } from "./MockSignalSource";
import { LivePipeline } from "./pipeline";
import type { SignalSample } from "./types";
import { WebSocketSignalSource } from "./WebSocketSignalSource";

/** Browser WebSocket stand-in (see WebSocketSignalSource.test.ts). */
class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  close() {
    this.onclose?.();
  }
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Run {
  /** seq of every sample the frames carried, in order */
  carried: number[];
  /** seq of latest() at each frame — what the game loop read before this change */
  latestPerFrame: number[];
  sent: number;
  frames: number;
}

/**
 * A 40 Hz device over the WebSocket source for `ms`, and a game loop at `fps` (no frames during `stall`).
 * Time advances 1 ms at a time; packets and frames land on their own schedules, as in the browser.
 */
function simulate(fps: number, ms: number, stall?: [number, number]): Run {
  let clock = 0;
  const src = new WebSocketSignalSource("ws://pk.test:81", { now: () => clock });
  const pipe = new LivePipeline();
  src.start();
  const sock = FakeSocket.all[FakeSocket.all.length - 1];
  sock.onopen?.();
  const run: Run = { carried: [], latestPerFrame: [], sent: 0, frames: 0 };
  pipe.step(src, 0); // the game's first frame: counting starts here (earlier packets are not this round's)
  const frameMs = 1000 / fps;
  let nextFrame = frameMs;
  for (let t = 1; t <= ms; t++) {
    clock = t;
    vi.advanceTimersByTime(1);
    if (t % 25 === 0) {
      sock.onmessage?.({ data: `{"nasalPercent":20,"speechDetected":true,"seq":${run.sent}}` });
      run.sent += 1;
    }
    if (t >= nextFrame) {
      nextFrame += frameMs;
      if (stall && t >= stall[0] && t < stall[1]) continue;
      const frame = pipe.step(src, t);
      run.frames += 1;
      run.carried.push(...(frame.samples ?? []).map((s: SignalSample) => s.seq as number));
      const latest = src.latest();
      if (latest) run.latestPerFrame.push(latest.seq as number);
    }
  }
  // one last frame picks up what arrived after the previous one
  run.carried.push(...(pipe.step(src, ms + 1).samples ?? []).map((s) => s.seq as number));
  return run;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const distinct = (list: number[]) => new Set(list).size;

describe("LivePipeline — every packet is processed exactly once (40 Hz device)", () => {
  it("at 60 fps: no loss, no duplicates (reading latest() once per frame read most packets twice)", () => {
    const r = simulate(60, 3000);
    expect(r.sent).toBe(120);
    expect(r.carried).toEqual(range(120));
    expect(r.latestPerFrame.length).toBeGreaterThan(1.4 * distinct(r.latestPerFrame));
  });

  it("at 30 fps: no loss, no duplicates (reading latest() once per frame lost ~1 in 4)", () => {
    const r = simulate(30, 3000);
    expect(r.carried).toEqual(range(120));
    const oldWay = distinct(r.latestPerFrame);
    expect(oldWay).toBeLessThan(0.8 * 120);
  });

  it("across a 500 ms stall of the game loop: the backlog arrives in one frame, still once each", () => {
    const r = simulate(60, 3000, [1000, 1500]);
    expect(r.carried).toEqual(range(120));
  });

  it("at a low 20 fps: no loss (reading latest() once per frame skipped every other packet)", () => {
    const r = simulate(20, 3000);
    expect(r.carried).toEqual(range(120));
    expect(distinct(r.latestPerFrame)).toBeLessThanOrEqual(61);
  });

  it("works the same for the simulated device (50 Hz) at 30 fps", () => {
    let clock = 0;
    const mock = new MockSignalSource(() => clock);
    const pipe = new LivePipeline();
    const seqs: number[] = [];
    pipe.step(mock, 0);
    for (let t = 1; t <= 2000; t++) {
      clock = t;
      if (t % 20 === 0) mock.tick();
      if (t % 33 === 0) seqs.push(...(pipe.step(mock, t).samples ?? []).map((s) => s.seq as number));
    }
    seqs.push(...(pipe.step(mock, 2001).samples ?? []).map((s) => s.seq as number));
    expect(seqs).toEqual(range(100));
  });

  it("reset() (pause / restart) skips what arrived meanwhile — those packets never count", () => {
    let clock = 0;
    const mock = new MockSignalSource(() => clock);
    const pipe = new LivePipeline();
    pipe.step(mock, 0);
    mock.tick();
    expect(pipe.step(mock, 16).samples).toHaveLength(1);
    pipe.reset(); // paused
    mock.tick();
    mock.tick();
    clock = 500;
    expect(pipe.step(mock, 500).samples).toHaveLength(0); // resumed: the paused packets are not this round's
    mock.tick();
    expect(pipe.step(mock, 516).samples).toHaveLength(1);
  });
});
