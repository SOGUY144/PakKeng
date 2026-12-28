import { describe, expect, it } from "vitest";
import { BaselineCollector, computeBaseline, floorsFor } from "./baseline";
import { CHILD_TEXT } from "./messages";
import { dbToRms, synthRun, type SynthSpec } from "./synthetic";

/** A steady room: band noise around `bandDb` with a small deterministic flutter (±0.8 dB). */
const room = (bandDb: number, extra: Partial<SynthSpec> = {}) => (_t: number, i: number): SynthSpec => {
  const r = dbToRms(bandDb + 0.8 * Math.sin(i * 1.7));
  return { nasalRms: r, oralRms: r * 1.2, wideAboveBandDb: 10, ...extra };
};

describe("computeBaseline — a quiet room", () => {
  const samples = synthRun(0, 3000, room(-85)); // 120 windows at 40 Hz
  const b = computeBaseline(samples);

  it("is valid with no problems and no child message", () => {
    expect(b.ok).toBe(true);
    expect(b.problems).toEqual([]);
    expect(b.messageKey).toBeNull();
    expect(b.frames).toBe(120);
    expect(b.durationMs).toBe(3000);
    expect(b.rateHz).toBeCloseTo(40, 6);
  });

  it("gives a per-channel noise floor for both level kinds (median), plus p90", () => {
    expect(b.band?.nasal.db).toBeCloseTo(-85, 0);
    expect(b.band?.oral.db).toBeCloseTo(-85 + 20 * Math.log10(1.2), 0);
    expect(b.wide?.nasal.db).toBeCloseTo(-75, 0);
    expect(b.band!.nasal.p90Db!).toBeGreaterThan(b.band!.nasal.db!);
    expect(b.band!.nasal.p90Db! - b.band!.nasal.db!).toBeLessThan(1.5);
    expect(b.bandRms!.nasal! / dbToRms(-85)).toBeCloseTo(1, 1);
    expect(floorsFor(b, "band")?.nasal).toBe(b.band?.nasal.db);
  });

  it("has no airflow rest baseline when the device sends no airflow (undefined, not 0)", () => {
    expect(b.airflow).toBeUndefined();
    expect(b.notes).toContain("no-airflow");
  });
});

describe("computeBaseline — robustness", () => {
  it("a short click (2 windows) does not move the floor and is not 'someone spoke'", () => {
    const samples = synthRun(0, 3000, (t, i) => (i === 40 || i === 41 ? { nasalRms: 0.3, oralRms: 0.3 } : room(-85)(t, i)));
    const b = computeBaseline(samples);
    expect(b.ok).toBe(true);
    expect(b.band?.nasal.db).toBeCloseTo(-85, 0);
    expect(b.loudFraction).toBeCloseTo(2 / 120, 6);
    expect(b.quietFrames).toBe(118);
  });

  it("someone speaking for 1 s → spoke-during-window, retry, gentle message", () => {
    const samples = synthRun(0, 3000, (t, i) =>
      t >= 1000 && t < 2000 ? { nasalRms: 0.01, oralRms: 0.05, speech: true } : room(-85)(t, i),
    );
    const b = computeBaseline(samples);
    expect(b.ok).toBe(false);
    expect(b.problems).toEqual(["spoke-during-window"]);
    expect(b.retry).toBe(true);
    expect(b.messageKey).toBe("baseline.spoke");
    // the floor still comes from the quiet part
    expect(b.band?.nasal.db).toBeCloseTo(-85, 0);
  });

  it("the firmware's speechDetected alone also counts as speaking (e.g. a voice just above a loud floor)", () => {
    const samples = synthRun(0, 3000, (t, i) => ({ ...room(-85)(t, i), speech: t < 800 }));
    expect(computeBaseline(samples).problems).toEqual(["spoke-during-window"]);
    expect(computeBaseline(samples, undefined, { useFirmwareSpeech: false }).ok).toBe(true);
  });
});

describe("computeBaseline — someone spoke for most of the window (no firmware flag)", () => {
  it("is spoke-during-window (retry), not room-too-loud: the median is the voice, but the level is far from steady", () => {
    // syllables 200 ms on / 100 ms off for 2.4 s, quiet otherwise; the firmware flag is not sent
    const samples = synthRun(0, 3000, (t, i) =>
      t >= 300 && t < 2700 && (t - 300) % 300 < 200 ? { nasalRms: 0.003, oralRms: 0.03 } : room(-85)(t, i),
    );
    const b = computeBaseline(samples, undefined, { useFirmwareSpeech: false });
    expect(b.problems).toEqual(["spoke-during-window"]);
    expect(b.retry).toBe(true);
  });
});

describe("computeBaseline — room too loud", () => {
  it("a steady loud room (band −60 dBFS) → room-too-loud with the gentle message", () => {
    const b = computeBaseline(synthRun(0, 3000, room(-60)));
    expect(b.problems).toEqual(["room-too-loud"]);
    expect(b.messageKey).toBe("baseline.roomTooLoud");
    expect(CHILD_TEXT[b.messageKey!]).toBe("ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ");
    expect(b.retry).toBe(false);
  });

  it("the limit is configurable and checked per level kind", () => {
    const samples = synthRun(0, 3000, room(-70)); // band −70 (limit −65), wide −60 (limit −55): fine
    expect(computeBaseline(samples).ok).toBe(true);
    expect(computeBaseline(samples, undefined, { maxRoomDb: { band: -75, wide: -55 } }).problems).toEqual(["room-too-loud"]);
  });
});

describe("computeBaseline — dead channel and data rate", () => {
  it("a nasal channel of digital zeros → nasal-dead (and its floor is null, not -Infinity)", () => {
    const b = computeBaseline(synthRun(0, 3000, (t, i) => ({ ...room(-85)(t, i), nasalRms: 0 })));
    expect(b.problems).toEqual(["nasal-dead"]);
    expect(b.band?.nasal.dead).toBe(true);
    expect(b.band?.nasal.db).toBeNull();
    expect(b.messageKey).toBe("baseline.channel");
  });

  it("someone talking through the whole window is speech, not two dead mics", () => {
    const talk = synthRun(0, 3000, () => ({ nasalRms: 0.003, oralRms: 0.03, speech: true }));
    const b = computeBaseline(talk);
    expect(b.problems).toEqual(["spoke-during-window"]);
    expect(b.messageKey).toBe("baseline.spoke");
    expect(b.band).toMatchObject({ nasal: { db: null, dead: false }, oral: { db: null, dead: false } });
  });

  it("an oral channel reported as JSON null on both pairs → oral-dead", () => {
    const samples = synthRun(0, 3000, room(-85)).map((s) => ({ ...s, oralDb: null, oralRms: null }));
    expect(computeBaseline(samples).problems).toEqual(["oral-dead"]);
  });

  it("a wide-band level at or below −96 dBFS counts as dead (same line as quality.ts)", () => {
    const samples = synthRun(0, 3000, room(-85)).map((s) => ({ ...s, nasalDb: -120 }));
    expect(computeBaseline(samples).problems).toContain("nasal-dead");
  });

  it("10 windows per second is below the 20 Hz minimum → too-few-samples", () => {
    const b = computeBaseline(synthRun(0, 3000, room(-85), 100));
    expect(b.rateHz).toBeCloseTo(10, 6);
    expect(b.problems).toEqual(["too-few-samples"]);
    expect(b.messageKey).toBe("baseline.connection");
  });

  it("a 0.5 s hole in the data → too-few-samples even if the average rate is fine", () => {
    const samples = synthRun(0, 3000, room(-85)).filter((s) => s.t < 1000 || s.t >= 1500);
    expect(computeBaseline(samples).maxGapMs).toBe(525);
    expect(computeBaseline(samples).problems).toContain("too-few-samples");
  });

  it("1.5 s of quiet is shorter than the 2 s minimum → too-short (retry)", () => {
    const b = computeBaseline(synthRun(0, 1500, room(-85)));
    expect(b.problems).toEqual(["too-short"]);
    expect(b.retry).toBe(true);
  });

  it("no samples at all → too-few-samples, never a floor of 0", () => {
    const b = computeBaseline([], { startT: 0, endT: 3000 });
    expect(b.ok).toBe(false);
    expect(b.problems).toEqual(["too-few-samples"]);
    expect(b.band).toBeNull();
    expect(b.wide).toBeNull();
  });
});

describe("computeBaseline — older devices and airflow", () => {
  it("a device that sends only nasalPercent + speechDetected: ok, but notes that levels are unknown", () => {
    const samples = synthRun(0, 3000, room(-85, { omit: ["wide", "band"] }));
    const b = computeBaseline(samples);
    expect(b.ok).toBe(true);
    expect(b.notes).toContain("no-level-data");
    expect(b.band).toBeNull();
    expect(b.wide).toBeNull();
  });

  it("airflow rest: mean and SD, plus median and a robust SD that ignore one quiet breath peak", () => {
    const flow = (i: number) => 10 + 0.3 * Math.sin(i * 2.1) + (i >= 60 && i < 66 ? 40 : 0);
    const samples = synthRun(0, 3000, (t, i) => ({ ...room(-85)(t, i), airflow: flow(i) }));
    const b = computeBaseline(samples);
    expect(b.airflow?.samples).toBe(120);
    expect(b.airflow?.mean).toBeCloseTo(12, 1);
    expect(b.airflow?.sd).toBeGreaterThan(8);
    expect(b.airflow?.median).toBeCloseTo(10, 0);
    expect(Math.abs(b.airflow!.median - 10)).toBeLessThan(0.3);
    expect(b.airflow?.robustSd).toBeLessThan(1);
  });
});

describe("BaselineCollector", () => {
  it("collects samples from start() for the configured window, then gives the same result as computeBaseline", () => {
    const c = new BaselineCollector({ durationMs: 2500 });
    c.start(1000);
    const samples = synthRun(900, 3000, room(-85)); // starts before and runs past the window
    for (const s of samples) c.push(s);
    expect(c.progress(2250)).toBeCloseTo(0.5, 6);
    expect(c.isDone(3499)).toBe(false);
    expect(c.isDone(3500)).toBe(true);
    const b = c.finish(3500);
    const inWindow = samples.filter((s) => s.t >= 1000 && s.t < 3500);
    expect(b).toEqual(computeBaseline(inWindow, { startT: 1000, endT: 3500 }, { durationMs: 2500 }));
    expect(b.frames).toBe(100);
    expect(b.ok).toBe(true);
  });

  it("finishing early reports too-short instead of pretending the window was complete", () => {
    const c = new BaselineCollector();
    c.start(0);
    for (const s of synthRun(0, 1000, room(-85))) c.push(s);
    expect(c.finish(1000).problems).toEqual(["too-short"]);
  });
});
