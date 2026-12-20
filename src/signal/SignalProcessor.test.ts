import { describe, expect, it } from "vitest";
import { PROCESSOR_DEFAULTS, SignalProcessor } from "./SignalProcessor";
import type { SignalSample } from "./types";

const voiced = (nasalPercent: number, t: number): SignalSample => ({ nasalPercent, speechDetected: true, t });

describe("SignalProcessor — display smoothing (brief 4.1: picture moves within ~0.2 s)", () => {
  it("smooths with τ ≈ 30 ms", () => {
    expect(PROCESSOR_DEFAULTS.smoothingTauMs).toBe(30);
  });

  it("shows 95% of a mid-word step change within 100 ms at 60 fps (was ~180 ms with τ = 60 ms)", () => {
    const p = new SignalProcessor();
    let t = 0;
    for (let i = 0; i < 10; i++) p.step(voiced(20, t), "connected", (t += 1000 / 60));
    const t0 = t;
    let reached: number | null = null;
    while (t - t0 < 400) {
      t += 1000 / 60;
      const f = p.step(voiced(60, t), "connected", t);
      if (reached === null && (f.nasal as number) >= 20 + 0.95 * 40) reached = t - t0;
    }
    expect(reached as number).toBeLessThanOrEqual(101);
  });

  it("onset stays immediate: the first voiced frame shows the raw value, not a blend", () => {
    const p = new SignalProcessor();
    p.step({ nasalPercent: 50, speechDetected: false, t: 0 }, "connected", 0);
    const f = p.step(voiced(12, 16), "connected", 16);
    expect(f.nasal).toBe(12);
    expect(f.oral).toBe(88);
  });
});

describe("SignalProcessor — the frame carries this frame's samples", () => {
  it("passes on the samples it is given, in order", () => {
    const p = new SignalProcessor();
    const batch = [voiced(10, 1), voiced(20, 2), voiced(30, 3)];
    const f = p.step(batch[2], "connected", 5, batch);
    expect(f.samples).toEqual(batch);
    expect(f.nasalRaw).toBe(30); // the picture still follows the newest sample
  });

  it("carries the samples on invalid frames too (the segmenter decides what to do with them)", () => {
    const p = new SignalProcessor();
    const batch = [voiced(10, 1)];
    expect(p.step(batch[0], "disconnected", 2, batch).samples).toEqual(batch);
  });

  it("callers that pass only the latest sample (older code, tests) get it counted once, never again", () => {
    const p = new SignalProcessor();
    const s = voiced(25, 0);
    expect(p.step(s, "connected", 0).samples).toEqual([s]);
    expect(p.step(s, "connected", 16).samples).toEqual([]);
    const s2 = voiced(26, 20);
    expect(p.step(s2, "connected", 33).samples).toEqual([s2]);
    p.reset(); // a pause does not make the same packet new again
    expect(p.step(s2, "connected", 50).samples).toEqual([]);
    expect(p.step(null, "connected", 66).samples).toEqual([]);
  });
});
