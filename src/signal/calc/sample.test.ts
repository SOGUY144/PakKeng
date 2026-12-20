import { describe, expect, it } from "vitest";
import { channelLevels, levelKindsOf, rmsToDb } from "./sample";
import { madSd, mean, median, percentile, sampleSd } from "./stats";

describe("rmsToDb", () => {
  it("is 20·log10 of a linear RMS with full scale 1.0", () => {
    expect(rmsToDb(1)).toBe(0);
    expect(rmsToDb(0.1)).toBeCloseTo(-20, 10);
    expect(rmsToDb(0.001)).toBeCloseTo(-60, 10);
  });
  it("gives -Infinity for digital silence and null for missing or broken values", () => {
    expect(rmsToDb(0)).toBe(-Infinity);
    expect(rmsToDb(undefined)).toBeNull();
    expect(rmsToDb(null)).toBeNull();
    expect(rmsToDb(Number.NaN)).toBeNull();
    expect(rmsToDb(-0.1)).toBeNull();
  });
});

describe("channelLevels", () => {
  const s = { t: 0, speechDetected: true, nasalDb: -40, oralDb: -30, nasalRms: 0.01, oralRms: 0.02 };
  it("reads the wide-band dBFS pair as sent", () => {
    expect(channelLevels(s, "wide")).toEqual({ nasal: -40, oral: -30 });
  });
  it("turns the band RMS pair into dBFS", () => {
    const b = channelLevels(s, "band");
    expect(b?.nasal).toBeCloseTo(-40, 10);
    expect(b?.oral).toBeCloseTo(rmsToDb(0.02)!, 10);
  });
  it("treats a JSON null (digital zero) as -Infinity, but a missing half of the pair as unknown", () => {
    expect(channelLevels({ t: 0, speechDetected: false, nasalDb: null, oralDb: -50 }, "wide")).toEqual({ nasal: -Infinity, oral: -50 });
    expect(channelLevels({ t: 0, speechDetected: false, nasalDb: -50 }, "wide")).toBeNull();
    expect(channelLevels({ t: 0, speechDetected: false }, "band")).toBeNull();
  });
  it("lists which level kinds a sample carries", () => {
    expect(levelKindsOf(s)).toEqual(["band", "wide"]);
    expect(levelKindsOf({ t: 0, speechDetected: true, nasalPercent: 30 })).toEqual([]);
  });
});

describe("stats", () => {
  it("median and percentile interpolate between ranks and ignore order", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(percentile([10, 20, 30, 40, 50], 90)).toBeCloseTo(46, 10);
    expect(percentile([5], 10)).toBe(5);
  });
  it("returns NaN for an empty list rather than a made-up 0", () => {
    expect(median([])).toBeNaN();
    expect(mean([])).toBeNaN();
    expect(sampleSd([1])).toBeNaN();
  });
  it("sampleSd uses n-1; madSd ignores a single outlier", () => {
    expect(sampleSd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    const steady = [1, 1.1, 0.9, 1, 1.05, 0.95, 1];
    expect(madSd([...steady, 50])).toBeLessThan(0.2);
    expect(sampleSd([...steady, 50])).toBeGreaterThan(10);
  });
});
