import { describe, expect, it } from "vitest";
import { BUDDY_TUNE } from "./buddyDrive";
import { BuddySignalReader, liveFromSample, type AirSample, type BatchSource } from "./buddySignal";

const NOW = 10_000;
/** Readings shaped like the demo source sends them (levels in dBFS). */
const sample = (p: Partial<AirSample> & Record<string, unknown> = {}): AirSample =>
  ({ nasalPercent: 20, speechDetected: true, nasalDb: -36, oralDb: -24, t: NOW - 20, ...p }) as AirSample;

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

  it("reads exactly `airflow` (protocol v2); other field names are ignored", () => {
    expect(liveFromSample(sample({ airflow: 40, airflowUnit: "raw" }), "connected", NOW)).toMatchObject({ hasAirflow: true, live: { airflow: 0.4 } });
    expect(liveFromSample(sample({ nasalAirflow: 60, nasalFlow: 60, airflowPercent: 60 }), "connected", NOW)).toMatchObject({
      hasAirflow: false,
      live: { airflow: 0 },
    });
  });

  it("no airflow field is not the same as zero airflow", () => {
    expect(liveFromSample(sample(), "connected", NOW).hasAirflow).toBe(false);
    const zero = liveFromSample(sample({ airflow: 0 }), "connected", NOW);
    expect(zero.hasAirflow).toBe(true);
    expect(zero.live.airflow).toBe(0);
  });

  it("negative or non-numeric airflow is not used (protocol: ignore)", () => {
    expect(liveFromSample(sample({ airflow: -3 }), "connected", NOW).hasAirflow).toBe(false);
    expect(liveFromSample(sample({ airflow: Number.NaN }), "connected", NOW).hasAirflow).toBe(false);
  });

  it("scales by the unit the device reports: raw 0–100, ml/s against a full scale of 150 ml/s", () => {
    expect(liveFromSample(sample({ airflow: 75, airflowUnit: "ml/s" }), "connected", NOW).live.airflow).toBeCloseTo(0.5, 5);
    expect(liveFromSample(sample({ airflow: 250, airflowUnit: "raw" }), "connected", NOW).live.airflow).toBe(1);
  });

  it("the reader keeps the unit the device announced once, until the link drops", () => {
    let latest: AirSample | null = sample({ airflow: 30, airflowUnit: "ml/s" });
    let conn: "connected" | "disconnected" = "connected";
    const src: BatchSource = { latest: () => latest, connection: () => conn };
    const r = new BuddySignalReader(src);
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.2, 5);
    latest = sample({ airflow: 30 });
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.2, 5);
    conn = "disconnected";
    r.read(NOW);
    conn = "connected";
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.3, 5);
  });

  it("takes every packet since the last frame once: a short nose puff between two frames is not missed", () => {
    let pending: AirSample[] = [];
    const last = sample({ airflow: 5 });
    const src: BatchSource = {
      latest: () => last,
      connection: () => "connected",
      samplesSince: (cursor: number) => {
        const out = { samples: cursor === Infinity ? [] : pending, next: 1 };
        pending = [];
        return out;
      },
    };
    const r = new BuddySignalReader(src);
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.05, 5);
    pending = [sample({ airflow: 80 }), sample({ airflow: 20 }), last];
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.8, 5);
    expect(r.read(NOW).live.airflow).toBeCloseTo(0.05, 5);
  });

  it("stale packets in the batch do not count", () => {
    let pending: AirSample[] = [];
    const src: BatchSource = {
      latest: () => sample({ airflow: 0 }),
      connection: () => "connected",
      samplesSince: (cursor: number) => ({ samples: cursor === Infinity ? [] : pending, next: 1 }),
    };
    const r = new BuddySignalReader(src);
    r.read(NOW);
    pending = [sample({ airflow: 90, t: NOW - 5000 })];
    expect(r.read(NOW).live.airflow).toBe(0);
  });
});
