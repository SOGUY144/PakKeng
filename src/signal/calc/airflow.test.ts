import { describe, expect, it } from "vitest";
import { detectActivity, speechSegments } from "./activity";
import { detectOnsets, nasalAirflow, type PlannedSyllable } from "./airflow";
import type { AirflowRest } from "./baseline";
import { dbToRms, synthRun, type SynthSpec } from "./synthetic";

const FLOORS = { band: { nasal: -70, oral: -70 } };
/** Rest airflow 5 (arbitrary "raw" unit) with a small flutter; the baseline says so. */
const REST: AirflowRest = { mean: 5, sd: 0.25, median: 5, robustSd: 0.25, samples: 120 };
const restFlow = (t: number) => 5 + 0.3 * Math.sin(t / 37);

type Sound = "sil" | "vowel" | "hum";
const SOUND: Record<Sound, Omit<SynthSpec, "airflow">> = {
  sil: { nasalRms: dbToRms(-75), oralRms: dbToRms(-75) },
  vowel: { nasalRms: dbToRms(-45), oralRms: dbToRms(-30), speech: true },
  hum: { nasalRms: dbToRms(-35), oralRms: dbToRms(-55), speech: true },
};

/** A trace on a 25 ms grid: `sound(t)` picks the acoustics, `flow(t)` the airflow (omit for no sensor). */
const trace = (ms: number, sound: (t: number) => Sound, flow?: (t: number) => number) =>
  synthRun(0, ms, (t) => ({ ...SOUND[sound(t)], ...(flow ? { airflow: flow(t) } : {}) }));

const inRange = (t: number, a: number, b: number) => t >= a && t < b;

describe("breaths are not nasal emission", () => {
  // "ปา" 300–600, a long nasal breath 700–1450 between the words, "ปา" again 1500–1800
  const samples = trace(
    2100,
    (t) => (inRange(t, 300, 600) || inRange(t, 1500, 1800) ? "vowel" : "sil"),
    (t) => restFlow(t) + (inRange(t, 700, 1450) ? 30 : 0),
  );
  const frames = detectActivity(samples, { floors: FLOORS });
  const r = nasalAirflow(frames, { rest: REST });

  it("finds one consonant window per word", () => {
    expect(r.windows.map((w) => w.onsetT)).toEqual([300, 1500]);
    expect(r.windowsUsed).toBe(2);
  });

  it("the 750 ms breath between the words is cut out, even where it touches the second /p/ window", () => {
    expect(r.breathMs).toBe(750);
    expect(r.windows[1].startT).toBe(1420);
    expect(r.windows[1].samples).toBe(4); // 1425 was breath; 1450–1525 remain
  });

  it("no leak is reported (a naive max over the attempt would have said +30)", () => {
    expect(r.emissionPeak).toBeLessThan(0.5);
    expect(r.leakDetected).toBe(false);
    const naive = Math.max(...samples.map((s) => s.airflow!)) - REST.median;
    expect(naive).toBeGreaterThan(29);
  });
});

describe("leak on /p/", () => {
  // "ปาปา": /p/ closure (silence) 300–375, vowel 375–600, closure 600–700, vowel 700–900. Air leaks through the
  // nose during each closure and burst ([onset − 100, onset + 40)).
  const leak = (t: number) => inRange(t, 275, 415) || inRange(t, 600, 740);
  const samples = trace(
    1300,
    (t) => (inRange(t, 375, 600) || inRange(t, 700, 900) ? "vowel" : "sil"),
    (t) => restFlow(t) + (leak(t) ? 20 : 0),
  );
  const frames = detectActivity(samples, { floors: FLOORS });

  it("the closure inside 'ปาปา' is short, so it is one speech segment with two energy onsets", () => {
    expect(speechSegments(frames)).toHaveLength(1);
    expect(detectOnsets(frames).map((i) => frames[i].t)).toEqual([375, 700]);
  });

  it("a packet without the band pair (wide level is ~10 dB higher) does not fake an onset", () => {
    const mixed = samples.map((s) => (s.t === 500 ? { ...s, nasalRms: undefined, oralRms: undefined, nasalDb: -20, oralDb: -20 } : s));
    const f = detectActivity(mixed, { floors: { ...FLOORS, wide: { nasal: -64, oral: -64 } } });
    expect(f.find((x) => x.t === 500)?.kind).toBe("wide");
    expect(detectOnsets(f).map((i) => f[i].t)).toEqual([375, 700]);
  });

  it("reports peak and mean above rest over the consonant windows and flags the leak", () => {
    const r = nasalAirflow(frames, { rest: REST, plan: [{ text: "ปา", pressure: "high" }, { text: "ปา", pressure: "high" }] });
    expect(r.alignment).toBe("matched");
    expect(r.windowsUsed).toBe(2);
    expect(r.emissionPeak).toBeGreaterThan(19.5);
    expect(r.emissionPeak).toBeLessThan(20.5);
    expect(r.emissionMean).toBeGreaterThan(15);
    expect(r.leakThreshold).toBeCloseTo(1, 6); // 4 × robust SD of rest
    expect(r.leakDetected).toBe(true);
    expect(r.restSource).toBe("baseline");
    expect(r.breathMs).toBe(0);
  });
});

describe("nasal consonants are not judged", () => {
  // "มาปา": hum /m/ 300–450 with real nasal airflow, /a/ 450–600, /p/ closure 600–700, /a/ 700–900, no leak on /p/
  const samples = trace(
    1300,
    (t) => (inRange(t, 300, 450) ? "hum" : inRange(t, 450, 600) || inRange(t, 700, 900) ? "vowel" : "sil"),
    (t) => restFlow(t) + (inRange(t, 300, 450) ? 25 : 0),
  );
  const frames = detectActivity(samples, { floors: FLOORS });
  const plan: PlannedSyllable[] = [
    { text: "มา", pressure: "nasal" },
    { text: "ปา", pressure: "high" },
  ];

  it("the /m/ window is excluded by the syllable plan, the /p/ window is judged, and there is no leak", () => {
    const r = nasalAirflow(frames, { rest: REST, plan });
    expect(r.alignment).toBe("matched");
    expect(r.windows.map((w) => [w.pressure, w.judged, w.excluded])).toEqual([
      ["nasal", false, "not-pressure"],
      ["high", true, null],
    ]);
    expect(r.windowsUsed).toBe(1);
    expect(r.leakDetected).toBe(false);
  });

  it("without a plan every onset is judged — the /m/ airflow would then read as a leak (callers must pass a plan)", () => {
    const r = nasalAirflow(frames, { rest: REST });
    expect(r.alignment).toBe("none");
    expect(r.leakDetected).toBe(true);
  });

  it("a plan that does not match the onsets found is not guessed at: no metric, reason plan-mismatch", () => {
    const r = nasalAirflow(frames, { rest: REST, plan: [...plan, { pressure: "high" }] });
    expect(r.alignment).toBe("mismatch");
    expect(r.reason).toBe("plan-mismatch");
    expect(r.emissionPeak).toBeUndefined();
    expect(r.emissionMean).toBeUndefined();
    expect(r.leakDetected).toBeUndefined();
  });

  it("…unless every planned syllable is high-pressure, then every onset is judged", () => {
    const r = nasalAirflow(frames, { rest: REST, plan: [{ pressure: "high" }, { pressure: "high" }, { pressure: "high" }] });
    expect(r.alignment).toBe("all-high");
    expect(r.windowsUsed).toBe(2);
  });
});

describe("no data is never reported as zero", () => {
  it("no airflow sensor → available false and every metric undefined", () => {
    const samples = trace(1000, (t) => (inRange(t, 300, 600) ? "vowel" : "sil"));
    const r = nasalAirflow(detectActivity(samples, { floors: FLOORS }), { rest: REST });
    expect(r.available).toBe(false);
    expect(r.reason).toBe("no-sensor");
    expect(r.emissionPeak).toBeUndefined();
    expect(r.emissionMean).toBeUndefined();
    expect(r.leakDetected).toBeUndefined();
    expect(r.windowsUsed).toBe(0);
  });

  it("no speech → reason no-speech, metrics undefined", () => {
    const r = nasalAirflow(detectActivity(trace(1000, () => "sil", restFlow), { floors: FLOORS }), { rest: REST });
    expect(r.available).toBe(true);
    expect(r.reason).toBe("no-speech");
    expect(r.emissionPeak).toBeUndefined();
  });

  it("only nasal syllables planned → no-pressure-windows, metrics undefined", () => {
    const samples = trace(1000, (t) => (inRange(t, 300, 600) ? "hum" : "sil"), restFlow);
    const r = nasalAirflow(detectActivity(samples, { floors: FLOORS }), { rest: REST, plan: [{ pressure: "nasal" }] });
    expect(r.reason).toBe("no-pressure-windows");
    expect(r.emissionMean).toBeUndefined();
  });

  it("a rest baseline with zero spread (constant sensor at rest) gives no leak verdict rather than a 0 threshold", () => {
    const samples = trace(
      1000,
      (t) => (inRange(t, 300, 600) ? "vowel" : "sil"),
      (t) => 5 + (inRange(t, 250, 275) ? 1 : 0),
    );
    const r = nasalAirflow(detectActivity(samples, { floors: FLOORS }), { rest: { ...REST, sd: 0, robustSd: 0 } });
    expect(r.emissionPeak).toBe(1);
    expect(r.leakThreshold).toBeUndefined();
    expect(r.leakDetected).toBeUndefined();
    // a real minimum in the sensor's unit makes the verdict possible again
    const withMin = nasalAirflow(detectActivity(samples, { floors: FLOORS }), {
      rest: { ...REST, sd: 0, robustSd: 0 },
      config: { minLeakDelta: 3 },
    });
    expect(withMin.leakDetected).toBe(false);
  });

  it("without a rest baseline the rest level is estimated from the quiet parts, but no leak verdict is given", () => {
    const samples = trace(
      1300,
      (t) => (inRange(t, 375, 600) || inRange(t, 700, 900) ? "vowel" : "sil"),
      (t) => restFlow(t) + (inRange(t, 275, 415) ? 20 : 0),
    );
    const r = nasalAirflow(detectActivity(samples, { floors: FLOORS }));
    expect(r.restSource).toBe("attempt");
    expect(r.restLevel).toBeGreaterThan(4.6);
    expect(r.restLevel).toBeLessThan(5.2);
    expect(r.emissionPeak).toBeGreaterThan(19);
    expect(r.leakDetected).toBeUndefined();
  });
});
