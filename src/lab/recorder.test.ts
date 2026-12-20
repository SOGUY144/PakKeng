import { afterEach, describe, expect, it, vi } from "vitest";
import { pollingFeed, readSample, TakeCollector } from "./recorder";

describe("readSample — defensive read of one sample (protocol v1 today, v2 fields when present)", () => {
  it("keeps today's fields, including -Infinity for a dead channel", () => {
    expect(readSample({ t: 5, nasalPercent: 28.5, speechDetected: true, nasalDb: -Infinity, oralDb: -24, clip: false })).toEqual({
      nasalPercent: 28.5,
      speechDetected: true,
      nasalDb: -Infinity,
      oralDb: -24,
      clip: false,
    });
  });

  it("records v2 fields when the device sends them", () => {
    const r = readSample({ t: 1, nasalPercent: 30, speechDetected: true, nasalRms: 0.01, oralRms: 0.03, airflow: 1.5, seq: 42, deviceId: "pk-01", fw: "2.0.1", deviceMs: 123456 });
    expect(r).toMatchObject({ nasalRms: 0.01, oralRms: 0.03, airflow: 1.5, seq: 42, deviceId: "pk-01", fw: "2.0.1", deviceMs: 123456 });
  });

  it("drops junk instead of recording it, and never invents speech", () => {
    const r = readSample({ nasalPercent: "abc", speechDetected: "yes", nasalDb: Number.NaN, oralDb: "x", clip: 1, seq: -3, deviceId: "", airflow: Infinity });
    expect(r).toEqual({ nasalPercent: null, speechDetected: false });
  });

  it("returns null for something that is not a sample", () => {
    expect(readSample(null)).toBeNull();
    expect(readSample(42)).toBeNull();
  });
});

describe("TakeCollector — every new sample once, timed from the take start", () => {
  it("records each new sample object once and ignores the same object polled again", () => {
    const c = new TakeCollector(1000);
    const a = { t: 1010, nasalPercent: 20, speechDetected: true };
    const b = { t: 1030, nasalPercent: 22, speechDetected: true };
    expect(c.offer(a, 1011)).toBe(true);
    expect(c.offer(a, 1015)).toBe(false);
    expect(c.offer(b, 1031)).toBe(true);
    expect(c.rows().map((r) => [r.t, r.nasalPercent])).toEqual([
      [10, 20],
      [30, 22],
    ]);
  });

  it("skips a sample received before the take started (stale reading)", () => {
    const c = new TakeCollector(1000);
    expect(c.offer({ t: 990, nasalPercent: 50, speechDetected: true }, 1001)).toBe(false);
    expect(c.rows()).toHaveLength(0);
  });

  it("uses the poll time when a sample has no receipt time", () => {
    const c = new TakeCollector(1000);
    c.offer({ nasalPercent: 20, speechDetected: true }, 1040.26);
    expect(c.rows()[0].t).toBe(40.3);
  });

  it("with sequence numbers: drops a repeated packet and counts missing ones", () => {
    const c = new TakeCollector(0);
    c.offer({ t: 1, nasalPercent: 20, speechDetected: true, seq: 10 }, 1);
    expect(c.offer({ t: 2, nasalPercent: 20, speechDetected: true, seq: 10 }, 2)).toBe(false);
    c.offer({ t: 3, nasalPercent: 20, speechDetected: true, seq: 11 }, 3);
    c.offer({ t: 4, nasalPercent: 20, speechDetected: true, seq: 14 }, 4);
    expect(c.rows().map((r) => r.seq)).toEqual([10, 11, 14]);
    expect(c.missedPackets()).toBe(2);
  });

  it("a device restart (seq going backwards) is not counted as missing packets", () => {
    const c = new TakeCollector(0);
    c.offer({ t: 1, nasalPercent: 20, speechDetected: true, seq: 500 }, 1);
    c.offer({ t: 2, nasalPercent: 20, speechDetected: true, seq: 0 }, 2);
    c.offer({ t: 3, nasalPercent: 20, speechDetected: true, seq: 1 }, 3);
    expect(c.missedPackets()).toBe(0);
    expect(c.rows()).toHaveLength(3);
  });

  it("reports no packet count when the device sends no sequence numbers", () => {
    const c = new TakeCollector(0);
    c.offer({ t: 1, nasalPercent: 20, speechDetected: true }, 1);
    expect(c.missedPackets()).toBeNull();
  });

  it("remembers the device id and firmware the samples carried", () => {
    const c = new TakeCollector(0);
    expect(c.deviceId()).toBeNull();
    c.offer({ t: 1, nasalPercent: 20, speechDetected: true }, 1);
    c.offer({ t: 2, nasalPercent: 20, speechDetected: true, deviceId: "pk-07", fw: "2.1" }, 2);
    expect(c.deviceId()).toBe("pk-07");
    expect(c.fw()).toBe("2.1");
  });

  it("stops at its row cap (a forgotten take cannot fill the storage)", () => {
    const c = new TakeCollector(0, 3);
    for (let i = 1; i <= 5; i++) c.offer({ t: i, nasalPercent: 20, speechDetected: true }, i);
    expect(c.rows()).toHaveLength(3);
    expect(c.full()).toBe(true);
  });
});

describe("pollingFeed — today's way to see every sample (polls latest())", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hands each poll's latest sample to the collector until stopped", () => {
    vi.useFakeTimers();
    let sample: object | null = null;
    const got: unknown[] = [];
    const stop = pollingFeed({ latest: () => sample }, (s) => got.push(s), 5);
    vi.advanceTimersByTime(5);
    sample = { t: 1, nasalPercent: 20, speechDetected: true };
    vi.advanceTimersByTime(10);
    stop();
    sample = { t: 2, nasalPercent: 30, speechDetected: true };
    vi.advanceTimersByTime(50);
    expect(got).toHaveLength(2);
    expect(got.every((s) => (s as { t: number }).t === 1)).toBe(true);
  });
});
