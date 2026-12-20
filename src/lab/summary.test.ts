import { describe, expect, it } from "vitest";
import { addTake, createSession, DEFAULT_CONFIG, planSteps } from "./protocol";
import { summarize, takeStats } from "./summary";
import type { LabSession, RawRow, SourceKind } from "./types";

/** `speech` frames at `value`, then `silence` frames at 50 (which must never count). */
function rows(value: number, speech = 30, silence = 10): RawRow[] {
  const out: RawRow[] = [];
  for (let i = 0; i < speech; i++) out.push({ t: i * 20, nasalPercent: value, speechDetected: true });
  for (let i = 0; i < silence; i++) out.push({ t: (speech + i) * 20, nasalPercent: 50, speechDetected: false });
  return out;
}

/**
 * values[f][i] = the nasal % read for the i-th oral and i-th nasal sentence in fitting f+1:
 * { oral: [..k], nasal: [..k] }.
 */
function session(values: { oral: number[]; nasal: number[] }[], source: SourceKind | ((f: number) => SourceKind) = "demo"): LabSession {
  const k = values[0].oral.length;
  let s = createSession("T01", { ...DEFAULT_CONFIG, fittings: values.length, perType: k }, new Date("2026-12-20T10:00:00Z"), "s1");
  values.forEach((v, f) => {
    for (const p of planSteps(k)) {
      const i = Math.floor((p.step - 1) / 2);
      const value = p.type === "oral" ? v.oral[i] : v.nasal[i];
      s = addTake(s, {
        id: `f${f + 1}s${p.step}`,
        fitting: f + 1,
        step: p.step,
        startedAt: "2026-12-20T10:00:00.000Z",
        durationMs: 800,
        source: typeof source === "function" ? source(f + 1) : source,
        deviceId: null,
        fw: null,
        missedPackets: null,
        rows: rows(value),
      });
    }
  });
  return s;
}

const CLEAN = [
  { oral: [19, 20, 21], nasal: [59, 60, 61] },
  { oral: [21, 22, 23], nasal: [61, 62, 63] },
  { oral: [18, 19, 20], nasal: [58, 59, 60] },
];

describe("take stats — only speech frames count", () => {
  it("averages speech frames and ignores silence, missing numbers and NaN", () => {
    const s = session([{ oral: [20], nasal: [60] }, { oral: [20], nasal: [60] }]);
    const take = { ...s.takes[0], rows: [...rows(20, 25, 40), { t: 1, nasalPercent: null, speechDetected: true }, { t: 2, nasalPercent: Number.NaN, speechDetected: true }] };
    const st = takeStats(take, 20);
    expect(st).toMatchObject({ totalFrames: 67, speechFrames: 25, mean: 20, enough: true });
  });

  it("marks a take with fewer speech frames than the criterion as not enough", () => {
    const s = session([{ oral: [20], nasal: [60] }, { oral: [20], nasal: [60] }]);
    const st = takeStats({ ...s.takes[0], rows: rows(20, 5, 100) }, 20);
    expect(st).toMatchObject({ speechFrames: 5, mean: 20, enough: false });
  });

  it("counts clipped frames and dead-channel frames (quality notes)", () => {
    const s = session([{ oral: [20], nasal: [60] }, { oral: [20], nasal: [60] }]);
    const r: RawRow[] = [
      { t: 0, nasalPercent: 20, speechDetected: true, clip: true },
      { t: 1, nasalPercent: 0, speechDetected: true, nasalDb: -Infinity, oralDb: -20 },
      { t: 2, nasalPercent: 20, speechDetected: true, nasalDb: -30, oralDb: -20 },
    ];
    expect(takeStats({ ...s.takes[0], rows: r }, 1)).toMatchObject({ clipFrames: 1, deadFrames: 1 });
  });
});

describe("summary — separation per fitting and repeatability across fittings", () => {
  it("clean separation in every fitting and small spread passes", () => {
    const sum = summarize(session(CLEAN));
    expect(sum.fittings.map((f) => [f.fitting, f.oralMean, f.nasalMean, f.separation, f.complete, f.separationOk])).toEqual([
      [1, 20, 60, 40, true, true],
      [2, 22, 62, 40, true, true],
      [3, 19, 59, 40, true, true],
    ]);
    // oral means 20, 22, 19 → sample SD √(14/3 / 2) = 1.5275, range 3
    expect(sum.oral.sd).toBeCloseTo(1.5275, 4);
    expect(sum.oral.range).toBe(3);
    expect(sum.nasal.sd).toBeCloseTo(1.5275, 4);
    expect(sum.nasal.range).toBe(3);
    expect(sum.reasons).toEqual([]);
    expect(sum.passed).toBe(true);
  });

  it("overlapping oral and nasal values fail on separation in every fitting", () => {
    const flat = { oral: [35, 35, 35], nasal: [45, 45, 45] };
    const sum = summarize(session([flat, flat, flat]));
    expect(sum.fittings.map((f) => f.separation)).toEqual([10, 10, 10]);
    expect(sum.oral.sd).toBe(0);
    expect(sum.passed).toBe(false);
    expect(sum.reasons).toEqual([{ code: "separation", fittings: [1, 2, 3] }]);
  });

  it("one weak fitting is enough to fail (separation must hold in every fitting)", () => {
    const sum = summarize(session([CLEAN[0], { oral: [30, 30, 30], nasal: [45, 45, 45] }, CLEAN[2]], "device"));
    expect(sum.reasons).toContainEqual({ code: "separation", fittings: [2] });
    expect(sum.passed).toBe(false);
  });

  it("drift between fittings fails repeatability even when every fitting separates well", () => {
    const sum = summarize(
      session([
        { oral: [20, 20, 20], nasal: [60, 60, 60] },
        { oral: [30, 30, 30], nasal: [70, 70, 70] },
        { oral: [40, 40, 40], nasal: [80, 80, 80] },
      ]),
    );
    expect(sum.fittings.every((f) => f.separationOk)).toBe(true);
    // 20, 30, 40 → SD 10, range 20
    expect(sum.oral).toMatchObject({ n: 3, sd: 10, range: 20, min: 20, max: 40 });
    expect(sum.nasal).toMatchObject({ n: 3, sd: 10, range: 20 });
    expect(sum.reasons).toEqual([
      { code: "spread", type: "oral", sd: 10 },
      { code: "spread", type: "nasal", sd: 10 },
    ]);
    expect(sum.passed).toBe(false);
  });

  it("too few speech frames in one take leaves that fitting incomplete and fails", () => {
    let s = session(CLEAN);
    s = { ...s, takes: s.takes.map((t) => (t.fitting === 2 && t.step === 3 ? { ...t, rows: rows(22, 5, 200) } : t)) };
    const sum = summarize(s);
    expect(sum.fittings[1]).toMatchObject({ complete: false, lowSpeech: 1, separationOk: null });
    expect(sum.reasons).toEqual([{ code: "low-speech", fittings: [2], takes: 1 }]);
    // repeatability is judged on complete fittings only (1 and 3): oral 20, 19
    expect(sum.oral.n).toBe(2);
    expect(sum.passed).toBe(false);
  });

  it("missing takes fail as incomplete", () => {
    const full = session(CLEAN);
    const partial = { ...full, takes: full.takes.filter((t) => t.fitting === 1) };
    const sum = summarize(partial);
    expect(sum.fittings.map((f) => [f.fitting, f.recorded, f.expected, f.complete])).toEqual([
      [1, 6, 6, true],
      [2, 0, 6, false],
      [3, 0, 6, false],
    ]);
    expect(sum.reasons).toContainEqual({ code: "missing-takes", fittings: [2, 3] });
    expect(sum.passed).toBe(false);
  });

  it("a redone take replaces the old one in the summary", () => {
    let s = session(CLEAN);
    // a bad first attempt of fitting 1 step 1 (oral read at 70), then the redo at 20
    s = { ...s, takes: s.takes.map((t) => (t.fitting === 1 && t.step === 1 ? { ...t, rows: rows(70) } : t)) };
    s = addTake(s, { ...s.takes[0], id: "redo", rows: rows(19) });
    const sum = summarize(s);
    expect(sum.fittings[0].oralMean).toBe(20);
    expect(sum.passed).toBe(true);
  });

  it("criteria are adjustable: the same data passes or fails with the bar moved", () => {
    const flat = { oral: [35, 35, 35], nasal: [45, 45, 45] };
    const s = session([flat, flat, flat]);
    expect(summarize(s, { minSeparation: 10, maxSd: 5, minSpeechFrames: 20 }).passed).toBe(true);
    expect(summarize(s, { minSeparation: 10.5, maxSd: 5, minSpeechFrames: 20 }).passed).toBe(false);
    expect(summarize(s, { minSeparation: 10, maxSd: 5, minSpeechFrames: 31 }).reasons[0]).toMatchObject({ code: "low-speech" });
  });

  it("says where the numbers came from: demo, device, or a mix", () => {
    expect(summarize(session(CLEAN, "demo")).source).toBe("demo");
    expect(summarize(session(CLEAN, "device")).source).toBe("device");
    expect(summarize(session(CLEAN, (f) => (f === 2 ? "device" : "demo"))).source).toBe("mixed");
    const empty = createSession("T01", DEFAULT_CONFIG, new Date(), "e");
    expect(summarize(empty).source).toBe("none");
    expect(summarize(empty).passed).toBe(false);
  });
});
