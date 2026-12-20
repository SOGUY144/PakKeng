import { describe, expect, it } from "vitest";
import { detectActivity } from "./activity";
import type { CalcSample } from "./sample";
import { addPower, dbToRms, synthRun, type SynthSpec } from "./synthetic";
import { meanOfFrameRatios, ratioOfSums, utteranceNasalance } from "./utterance";

const FLOORS = { band: { nasal: -70, oral: -70 } };

/** A window with the oral band at `oralDb` and the nasal band at `pct` % nasalance (A_n/(A_n+A_o)). */
const vowel = (oralDb: number, pct: number, extra: Partial<SynthSpec> = {}): SynthSpec => {
  const o = dbToRms(oralDb);
  return { oralRms: o, nasalRms: (o * pct) / (100 - pct), speech: true, ...extra };
};
const silence: SynthSpec = { nasalRms: dbToRms(-75), oralRms: dbToRms(-75) };

describe("ratio of sums vs mean of frame ratios (why the module reports the first as `value`)", () => {
  // 10 loud vowel windows at 20 % (the first two are the onset hold), then 4 soft windows that just clear the
  // margin and read 50 % (at low SNR the ratio drifts toward 50 %), then silence.
  const samples = synthRun(0, 600, (t) => (t < 250 ? vowel(-30, 20) : t < 350 ? vowel(-56, 50) : silence));
  const frames = detectActivity(samples, { floors: FLOORS });
  const r = utteranceNasalance(frames);

  it("uses exactly the 12 windows that clear the rule", () => {
    expect(r.framesUsed).toBe(12);
    expect(r.method).toBe("rms-sum-ratio");
  });

  it("ratio of sums weights each window by its amplitude: the loud 20 % vowel dominates (≈ 21.2 %)", () => {
    const A = dbToRms(-30);
    const a = dbToRms(-56);
    const expected = (100 * (8 * 0.25 * A + 4 * a)) / (8 * 0.25 * A + 4 * a + 8 * A + 4 * a);
    expect(r.value).toBeCloseTo(expected, 6);
    expect(r.value).toBeCloseTo(21.2, 1);
  });

  it("the mean of frame ratios gives the soft windows full weight (30 %) — reported as meanFrameRatio", () => {
    expect(r.meanFrameRatio).toBeCloseTo((8 * 20 + 4 * 50) / 12, 6);
  });

  it("the two helpers agree when all windows have the same ratio", () => {
    const pairs = [
      { nasal: 0.1, oral: 0.4 },
      { nasal: 0.01, oral: 0.04 },
    ];
    expect(ratioOfSums(pairs)).toBeCloseTo(20, 10);
    expect(meanOfFrameRatios(pairs)).toBeCloseTo(20, 10);
    expect(ratioOfSums([])).toBeUndefined();
  });
});

describe("only speech windows count", () => {
  it("the firmware's hangover over room noise does not drag the value toward 50 % (review finding)", () => {
    // 400 ms vowel at 20 %, then 150 ms where the firmware still says speech but only room noise (≈ 50 %) is left
    const samples = synthRun(0, 700, (t) => (t < 400 ? vowel(-35, 20) : { ...silence, speech: t < 550 }));
    const frames = detectActivity(samples, { floors: FLOORS });
    const r = utteranceNasalance(frames);
    expect(r.value).toBeCloseTo(20, 6);

    // what a plain average of nasalPercent over speechDetected windows would have said
    const naive = samples.filter((s) => s.speechDetected).map((s) => s.nasalPercent!);
    const naiveMean = naive.reduce((a, b) => a + b, 0) / naive.length;
    expect(naiveMean).toBeGreaterThan(25);
  });

  it("falls back to the device's nasalPercent when the band RMS pair is missing (method percent-mean)", () => {
    const samples = synthRun(0, 500, (t) => (t < 400 ? vowel(-35, 20, { omit: ["band"] }) : { ...silence, omit: ["band"] }));
    const r = utteranceNasalance(detectActivity(samples, { floors: { wide: { nasal: -70, oral: -70 } } }));
    expect(r.method).toBe("percent-mean");
    expect(r.value).toBeCloseTo(20, 6);
  });

  it("a window missing the RMS pair is left out; the other windows still give the sum ratio", () => {
    const samples = synthRun(0, 500, (t) => vowel(-35, 20, t === 200 ? { omit: ["band"] } : {}));
    const r = utteranceNasalance(detectActivity(samples, { floors: { wide: { nasal: -70, oral: -70 } }, config: { levelKind: "wide" } }));
    expect(r.method).toBe("rms-sum-ratio");
    expect(r.framesUsed).toBe(17); // 20 windows − 2 onset hold − 1 without the pair
    expect(r.value).toBeCloseTo(20, 6);
  });

  it("speech windows with neither the RMS pair nor nasalPercent → value undefined and never usable", () => {
    const samples = synthRun(0, 500, vowel(-35, 20, { omit: ["band", "percent"] }));
    const r = utteranceNasalance(detectActivity(samples, { floors: { wide: { nasal: -70, oral: -70 } } }));
    expect(r.value).toBeUndefined();
    expect(r.flags).toContain("no-value");
    expect(r.usable).toBe(false);
  });

  it("no speech at all → value undefined (never 0) and not usable", () => {
    const r = utteranceNasalance(detectActivity(synthRun(0, 500, silence), { floors: FLOORS }));
    expect(r.value).toBeUndefined();
    expect(r.meanFrameRatio).toBeUndefined();
    expect(r.method).toBeNull();
    expect(r.flags).toEqual(["no-speech"]);
    expect(r.usable).toBe(false);
  });
});

describe("flags", () => {
  it("too-short: fewer than 150 ms of used windows (value is still reported for the adult corner)", () => {
    const samples = synthRun(0, 400, (t) => (t < 125 ? vowel(-35, 20) : silence)); // 5 windows, 2 onset-hold → 75 ms
    const r = utteranceNasalance(detectActivity(samples, { floors: FLOORS }));
    expect(r.usedMs).toBe(75);
    expect(r.flags).toContain("too-short");
    expect(r.usable).toBe(false);
    expect(r.value).toBeCloseTo(20, 6);
  });

  it("clipped: more than 20 % of the speech windows clip → not usable; clipped windows never enter the value", () => {
    const samples = synthRun(0, 700, (t, i) =>
      t < 500 ? (i % 3 === 0 && i > 2 ? vowel(-3, 80, { clip: true }) : vowel(-35, 20)) : silence,
    );
    const r = utteranceNasalance(detectActivity(samples, { floors: FLOORS }));
    expect(r.clipFraction).toBeGreaterThan(0.2);
    expect(r.flags).toContain("clipped");
    expect(r.usable).toBe(false);
    expect(r.value).toBeCloseTo(20, 6);
  });

  it("nasal-weak: an oral /pa/ whose nasal channel stays within 6 dB of its floor (value is a noise-limited upper bound)", () => {
    const samples = synthRun(0, 600, (t) =>
      t < 500 ? { oralRms: dbToRms(-35), nasalRms: dbToRms(-70 + 3), speech: true } : silence,
    );
    const r = utteranceNasalance(detectActivity(samples, { floors: FLOORS }));
    expect(r.flags).toContain("nasal-weak");
    expect(r.flags).not.toContain("oral-weak");
    expect(r.usable).toBe(true);
  });

  it("oral-weak: a hum whose oral channel stays near its floor", () => {
    const samples = synthRun(0, 600, (t) =>
      t < 500 ? { nasalRms: dbToRms(-35), oralRms: dbToRms(-70 + 2), speech: true } : silence,
    );
    const r = utteranceNasalance(detectActivity(samples, { floors: FLOORS }));
    expect(r.flags).toEqual(["oral-weak"]);
    expect(r.value).toBeGreaterThan(95);
  });

  it("coverage = used windows / windows inside speech segments; below 30 % → low-coverage", () => {
    // loud 150 ms, then 450 ms weak (between the margins) keeps the segment open without being used
    const samples = synthRun(0, 900, (t) => (t < 150 ? vowel(-35, 20) : t < 600 ? vowel(-70 + 8, 20) : silence));
    const r = utteranceNasalance(detectActivity(samples, { floors: FLOORS }));
    expect(r.framesUsed).toBe(4);
    expect(r.framesActive).toBe(24 + 6); // 6 loud + 18 weak, then 6 hangover windows
    expect(r.coverage).toBeCloseTo(4 / 30, 6);
    expect(r.flags).toContain("low-coverage");
  });

  it("says when the loudness rule could not be applied (old device / no baseline)", () => {
    const v1 = synthRun(0, 500, vowel(-35, 20, { omit: ["band", "wide"] }));
    expect(utteranceNasalance(detectActivity(v1, { floors: FLOORS })).flags).toContain("no-level-check");
    const noFloors = synthRun(0, 500, vowel(-35, 20));
    expect(utteranceNasalance(detectActivity(noFloors)).flags).toContain("no-baseline");
  });
});

describe("optional noise subtraction (off by default — validate before use)", () => {
  // true 20 % (oral −40 dB band), equal room noise 12 dB below the oral level in both channels
  const N = dbToRms(-52);
  const S_o = dbToRms(-40);
  const S_n = S_o / 4;
  const samples: CalcSample[] = synthRun(0, 600, (t) =>
    t < 500 ? { oralRms: addPower(S_o, N), nasalRms: addPower(S_n, N), speech: true } : { nasalRms: N, oralRms: N },
  );
  const frames = detectActivity(samples, { floors: { band: { nasal: -52, oral: -52 } } });

  it("without it, noise at +12 dB margin biases a true 20 % up to ≈ 25.6 %", () => {
    expect(utteranceNasalance(frames).value).toBeCloseTo(25.6, 1);
  });

  it("if subtraction leaves nothing, the attempt is not usable (no made-up value)", () => {
    const r = utteranceNasalance(frames, { noiseRms: { nasal: 1, oral: 1 } });
    expect(r.value).toBeUndefined();
    expect(r.usable).toBe(false);
  });

  it("subtracting the baseline noise power per channel recovers 20 %", () => {
    const r = utteranceNasalance(frames, { noiseRms: { nasal: N, oral: N } });
    expect(r.noiseSubtracted).toBe(true);
    expect(r.value).toBeCloseTo(20, 6);
  });
});
