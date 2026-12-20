import { describe, expect, it } from "vitest";
import { ActivityDetector, detectActivity, speechSegments, type ActivityFrame } from "./activity";
import { computeBaseline } from "./baseline";
import type { CalcSample } from "./sample";
import { dbToRms, synthRun, synthSample, type SynthSpec } from "./synthetic";

/** Band levels in dBFS → a synthetic window (oral louder unless told otherwise). */
const at = (oralDb: number, nasalDb = oralDb - 15, extra: Partial<SynthSpec> = {}): SynthSpec => ({
  nasalRms: dbToRms(nasalDb),
  oralRms: dbToRms(oralDb),
  speech: true,
  ...extra,
});

/** Floors of −70 dBFS on both channels (band). */
const FLOORS = { band: { nasal: -70, oral: -70 } };

const whys = (frames: ActivityFrame[]) => frames.map((f) => f.why);
const used = (frames: ActivityFrame[]) => frames.filter((f) => f.useForNasalance).length;

describe("relative + absolute loudness rule", () => {
  it("the louder channel must be ≥ floor + 12 dB (default margin): +11 dB never counts, +13 dB does", () => {
    const soft = detectActivity(synthRun(0, 500, at(-70 + 11)), { floors: FLOORS });
    expect(used(soft)).toBe(0);
    expect(soft.every((f) => f.why === "quiet")).toBe(true);
    const ok = detectActivity(synthRun(0, 500, at(-70 + 13)), { floors: FLOORS });
    expect(ok[ok.length - 1].why).toBe("used");
    expect(ok[ok.length - 1].aboveFloorDb).toBeCloseTo(13, 6);
  });

  it("the margin is configurable (15 dB)", () => {
    const frames = detectActivity(synthRun(0, 500, at(-70 + 13)), { floors: FLOORS, config: { marginDb: 15 } });
    expect(used(frames)).toBe(0);
  });

  it("in a very quiet room, 25 dB above the floor is still not speech if below the absolute floor (−60 dBFS band)", () => {
    const frames = detectActivity(synthRun(0, 500, at(-70)), { floors: { band: { nasal: -95, oral: -95 } } });
    expect(used(frames)).toBe(0);
    expect(frames[5].why).toBe("below-absolute");
    expect(frames[5].aboveFloorDb).toBeCloseTo(25, 6);
  });

  it("each channel is compared with its own floor: a nasal-heavy /m/ counts even when the oral channel is near its floor", () => {
    const floors = { band: { nasal: -90, oral: -60 } };
    const frames = detectActivity(synthRun(0, 300, at(-58, -50)), { floors });
    const last = frames[frames.length - 1];
    expect(last.nasalAboveDb).toBeCloseTo(40, 6);
    expect(last.oralAboveDb).toBeCloseTo(2, 6);
    expect(last.aboveFloorDb).toBeCloseTo(40, 6);
    expect(last.why).toBe("used");
  });

  it("the margin and the absolute level must be met by the same channel", () => {
    // nasal is +12 over its floor but below −60; oral is above −60 but sits on its own floor
    const floors = { band: { nasal: -85, oral: -62 } };
    const frames = detectActivity(synthRun(0, 300, at(-60, -73)), { floors, config: { combine: "level" } });
    expect(used(frames)).toBe(0);
  });

  it("accepts a BaselineResult directly and uses its band floors", () => {
    const quiet = synthRun(0, 3000, { nasalRms: dbToRms(-80), oralRms: dbToRms(-80) });
    const baseline = computeBaseline(quiet);
    const frames = detectActivity(synthRun(3000, 400, at(-40)), { baseline });
    expect(frames[0].kind).toBe("band");
    expect(frames[frames.length - 1].aboveFloorDb).toBeCloseTo(40, 6);
  });
});

describe("onset hold and offset hysteresis", () => {
  it("must be held 50 ms before it counts: the first two 25 ms windows are onset-hold, not used", () => {
    const frames = detectActivity(synthRun(0, 200, at(-40)), { floors: FLOORS });
    expect(whys(frames).slice(0, 4)).toEqual(["onset-hold", "onset-hold", "used", "used"]);
    expect(frames[0].active).toBe(false);
    expect(frames[2].active).toBe(true);
  });

  it("a click shorter than the hold never becomes speech", () => {
    const samples = synthRun(0, 500, (t) => (t === 100 || t === 125 ? at(-20) : at(-75)));
    const frames = detectActivity(samples, { floors: FLOORS });
    expect(frames.some((f) => f.active)).toBe(false);
    expect(speechSegments(frames)).toEqual([]);
  });

  it("a dip between the release (+6) and onset (+12) margins keeps the segment but is not used for nasalance", () => {
    const samples = synthRun(0, 600, (t) => (t >= 200 && t < 300 ? at(-70 + 8) : at(-40)));
    const frames = detectActivity(samples, { floors: FLOORS });
    const dip = frames.filter((f) => f.t >= 200 && f.t < 300);
    expect(dip.every((f) => f.active && f.why === "weak" && !f.useForNasalance)).toBe(true);
    expect(speechSegments(frames)).toHaveLength(1);
  });

  it("a short pause (< 150 ms) is hangover inside one segment; a long pause ends it", () => {
    const short = synthRun(0, 800, (t) => (t >= 300 && t < 400 ? at(-75, -90, { speech: false }) : at(-40)));
    const fShort = detectActivity(short, { floors: FLOORS });
    expect(fShort.filter((f) => f.t >= 300 && f.t < 400).every((f) => f.why === "hangover" && f.active)).toBe(true);
    expect(speechSegments(fShort)).toHaveLength(1);

    const long = synthRun(0, 1200, (t) => (t >= 300 && t < 700 ? at(-75, -90, { speech: false }) : at(-40)));
    const fLong = detectActivity(long, { floors: FLOORS });
    const segs = speechSegments(fLong);
    expect(segs).toHaveLength(2);
    // the second segment starts where the voice came back (onset-hold windows included), not where it was confirmed
    expect(segs[1].startT).toBe(700);
    // hangover: windows up to 150 ms after the last loud one are still active, the next is not
    expect(fLong.find((f) => f.t === 425)?.active).toBe(true);
    expect(fLong.find((f) => f.t === 450)?.active).toBe(false);
  });

  it("a hole in the data longer than 300 ms ends the segment (unknown audio is never bridged)", () => {
    const samples = synthRun(0, 1000, at(-40)).filter((s) => s.t < 300 || s.t >= 700);
    const frames = detectActivity(samples, { floors: FLOORS });
    expect(speechSegments(frames)).toHaveLength(2);
    expect(frames.find((f) => f.t === 700)?.why).toBe("onset-hold");
  });

  it("hold and hangover are configurable", () => {
    const frames = detectActivity(synthRun(0, 200, at(-40)), { floors: FLOORS, config: { onsetHoldMs: 0 } });
    expect(frames[0].why).toBe("used");
  });
});

describe("combining with the firmware's speechDetected", () => {
  it("default 'both': loud but firmware says silent → firmware-silent, not speech", () => {
    const frames = detectActivity(synthRun(0, 300, at(-40, -55, { speech: false })), { floors: FLOORS });
    expect(used(frames)).toBe(0);
    expect(frames[3].why).toBe("firmware-silent");
  });

  it("default 'both': the firmware's 150 ms hangover over room noise is not used for nasalance (review finding)", () => {
    // 400 ms of speech, then the firmware keeps saying speech for 150 ms while the level is back at the floor
    const samples = synthRun(0, 700, (t) => (t < 400 ? at(-40) : at(-70, -70, { speech: t < 550 })));
    const frames = detectActivity(samples, { floors: FLOORS });
    const tail = frames.filter((f) => f.t >= 400 && f.t < 550);
    expect(tail.every((f) => !f.useForNasalance)).toBe(true);
    expect(tail.every((f) => f.why === "hangover")).toBe(true);
  });

  it("'level' ignores the firmware; 'firmware' ignores the level (and says so with kind = null)", () => {
    const lv = detectActivity(synthRun(0, 300, at(-40, -55, { speech: false })), { floors: FLOORS, config: { combine: "level" } });
    expect(lv[lv.length - 1].why).toBe("used");
    const fw = detectActivity(synthRun(0, 300, at(-75, -90, { speech: true })), { floors: FLOORS, config: { combine: "firmware" } });
    expect(fw[fw.length - 1].why).toBe("used");
    expect(fw[fw.length - 1].kind).toBeNull();
  });
});

describe("level sources and frame validity", () => {
  it("prefers the band level; falls back to wide-band dB when the device sends no band RMS", () => {
    const wideOnly = synthRun(0, 300, at(-40, -55, { omit: ["band"], wideAboveBandDb: 0 }));
    const frames = detectActivity(wideOnly, { floors: { wide: { nasal: -70, oral: -70 } } });
    expect(frames[0].kind).toBe("wide");
    expect(frames[frames.length - 1].why).toBe("used");
  });

  it("never compares a band level with a wide-band floor: without a matching floor only the absolute rule applies", () => {
    const frames = detectActivity(synthRun(0, 300, at(-40)), { floors: { wide: { nasal: -30, oral: -30 } }, config: { levelKind: "band" } });
    expect(frames[0].kind).toBe("band");
    expect(frames[0].aboveFloorDb).toBeNull();
    expect(frames[frames.length - 1].why).toBe("used");
  });

  it("an old device (no levels): the firmware decides, and requireLevel turns that off", () => {
    const v1 = synthRun(0, 300, at(-40, -55, { omit: ["band", "wide"] }));
    const frames = detectActivity(v1, { floors: FLOORS });
    expect(frames[0].kind).toBeNull();
    expect(frames[frames.length - 1].why).toBe("used");
    const strict = detectActivity(v1, { floors: FLOORS, config: { requireLevel: true } });
    expect(used(strict)).toBe(0);
    expect(strict[0].why).toBe("no-level");
  });

  it("clipped windows keep the segment going but are not used; a dead channel is never used", () => {
    const samples = synthRun(0, 400, (t) => at(-40, -55, { clip: t === 200 }));
    const frames = detectActivity(samples, { floors: FLOORS });
    const clipped = frames.find((f) => f.t === 200)!;
    expect(clipped.active).toBe(true);
    expect(clipped.why).toBe("clip");
    expect(clipped.useForNasalance).toBe(false);

    const dead: CalcSample[] = synthRun(0, 300, at(-40)).map((s) => ({ ...s, nasalRms: 0, nasalDb: null }));
    const df = detectActivity(dead, { floors: FLOORS });
    expect(used(df)).toBe(0);
    expect(df[0].why).toBe("channel");
  });

  it("is a step-by-step detector too: same answers as the batch call, and reset() forgets the state", () => {
    const samples = synthRun(0, 400, at(-40));
    const d = new ActivityDetector({ floors: FLOORS });
    const stepped = samples.map((s) => d.step(s));
    expect(stepped).toEqual(detectActivity(samples, { floors: FLOORS }));
    d.reset();
    expect(d.step(synthSample(1000, at(-40))).why).toBe("onset-hold");
  });
});
