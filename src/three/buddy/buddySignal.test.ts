import { describe, expect, it } from "vitest";
import type { SignalSample } from "../../signal/types";
import { BUDDY_TUNE } from "./buddyDrive";
import { liveFromSample } from "./buddySignal";

const NOW = 10_000;
/** Readings shaped like the demo source sends them (levels in dBFS). */
const sample = (p: Partial<SignalSample> & Record<string, unknown> = {}): SignalSample =>
  ({ nasalPercent: 20, speechDetected: true, nasalDb: -36, oralDb: -24, t: NOW - 20, ...p }) as SignalSample;

describe("buddySignal: reading the device for the buddy", () => {
  it("a normal speaking voice is above the buddy's minimum loudness", () => {
    const r = liveFromSample(sample(), "connected", NOW);
    expect(r.fresh).toBe(true);
    expect(r.live.loudness).toBeGreaterThan(BUDDY_TUNE.minLoud);
    expect(r.live.nasalance).toBe(20);
  });

  it("a very quiet voice (≈ −52 dBFS) stays below the minimum, whatever its nasal share", () => {
    const r = liveFromSample(sample({ nasalDb: -55, oralDb: -54, nasalPercent: 50 }), "connected", NOW);
    expect(r.live.loudness).toBeLessThan(BUDDY_TUNE.minLoud);
    expect(r.live.nasalance).toBe(50);
  });

  it("no detected speech (room noise, breathing) counts as silence", () => {
    expect(liveFromSample(sample({ speechDetected: false }), "connected", NOW).live.loudness).toBe(0);
  });

  it("old, missing or disconnected data shows nothing (never a frozen picture)", () => {
    expect(liveFromSample(sample({ t: NOW - 1000 }), "connected", NOW)).toMatchObject({ fresh: false, live: { loudness: 0 } });
    expect(liveFromSample(null, "connected", NOW)).toMatchObject({ fresh: false, live: { loudness: 0 } });
    expect(liveFromSample(sample(), "disconnected", NOW)).toMatchObject({ fresh: false, live: { loudness: 0 } });
  });

  it("a dead mic channel makes the ratio meaningless → treated as no data", () => {
    expect(liveFromSample(sample({ nasalDb: -Infinity }), "connected", NOW)).toMatchObject({ fresh: false, live: { loudness: 0 } });
  });

  it("without level fields it falls back to the device's speech flag", () => {
    const r = liveFromSample(sample({ nasalDb: undefined, oralDb: undefined }), "connected", NOW);
    expect(r.live.loudness).toBeGreaterThan(BUDDY_TUNE.minLoud);
  });

  it("nasalance is clamped to 0..100", () => {
    expect(liveFromSample(sample({ nasalPercent: 140 }), "connected", NOW).live.nasalance).toBe(100);
    expect(liveFromSample(sample({ nasalPercent: Number.NaN }), "connected", NOW).fresh).toBe(false);
  });

  it("reads nasal airflow when the device sends it (0..1 or a percentage), otherwise reports it as missing", () => {
    expect(liveFromSample(sample(), "connected", NOW)).toMatchObject({ hasAirflow: false, live: { airflow: 0 } });
    expect(liveFromSample(sample({ airflow: 0.4 }), "connected", NOW)).toMatchObject({ hasAirflow: true, live: { airflow: 0.4 } });
    expect(liveFromSample(sample({ nasalAirflow: 60 }), "connected", NOW).live.airflow).toBeCloseTo(0.6, 5);
  });
});
