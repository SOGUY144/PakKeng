import { describe, expect, it } from "vitest";
import { addTake, createSession, DEFAULT_CONFIG, planSteps, redoFitting } from "./protocol";
import { nextOpen, summarize, takeStats } from "./summary";
import type { Criteria, LabSession, RawRow, SourceKind } from "./types";

/** `speech` frames at `value`, then `silence` frames at 50 (which must never count). */
function rows(value: number, speech = 30, silence = 10): RawRow[] {
  const out: RawRow[] = [];
  for (let i = 0; i < speech; i++) out.push({ t: i * 20, nasalPercent: value, speechDetected: true });
  for (let i = 0; i < silence; i++) out.push({ t: (speech + i) * 20, nasalPercent: 50, speechDetected: false });
  return out;
}

/** The numbers the first version shipped with; saved runs still carry them. */
const OLD: Criteria = { minSeparation: 20, maxRange: null, maxSd: 5, minSpeechFrames: 20 };

/**
 * values[f][i] = the nasal % read for the i-th oral and i-th nasal sentence in fitting f+1:
 * { oral: [..k], nasal: [..k] }.
 */
function session(values: { oral: number[]; nasal: number[] }[], source: SourceKind | ((f: number) => SourceKind) = "demo"): LabSession {
  const k = values[0].oral.length;
  let s = createSession("T01", { fittings: values.length, perType: k, criteria: OLD }, new Date("2026-12-20T10:00:00Z"), "s1");
  values.forEach((v, f) => {
    for (const p of planSteps({ perType: k })) {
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
    expect(st).toMatchObject({ totalFrames: 67, speechFrames: 25, mean: 20, problem: null });
  });

  it("marks a take with fewer speech frames than the criterion as not enough", () => {
    const s = session([{ oral: [20], nasal: [60] }, { oral: [20], nasal: [60] }]);
    const st = takeStats({ ...s.takes[0], rows: rows(20, 5, 100) }, 20);
    expect(st).toMatchObject({ speechFrames: 5, mean: 20, problem: "low-speech" });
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
    expect(sum.met).toBe(true);
  });

  it("overlapping oral and nasal values fail on separation in every fitting", () => {
    const flat = { oral: [35, 35, 35], nasal: [45, 45, 45] };
    const sum = summarize(session([flat, flat, flat]));
    expect(sum.fittings.map((f) => f.separation)).toEqual([10, 10, 10]);
    expect(sum.oral.sd).toBe(0);
    expect(sum.met).toBe(false);
    expect(sum.reasons).toEqual([{ code: "separation", fittings: [1, 2, 3] }]);
  });

  it("one weak fitting is enough to fail (separation must hold in every fitting)", () => {
    const sum = summarize(session([CLEAN[0], { oral: [30, 30, 30], nasal: [45, 45, 45] }, CLEAN[2]], "device"));
    expect(sum.reasons).toContainEqual({ code: "separation", fittings: [2] });
    expect(sum.met).toBe(false);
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
      { code: "spread", type: "oral", measure: "sd", value: 10 },
      { code: "spread", type: "nasal", measure: "sd", value: 10 },
    ]);
    expect(sum.met).toBe(false);
  });

  it("too few speech frames in one take leaves that fitting incomplete and fails", () => {
    let s = session(CLEAN);
    s = { ...s, takes: s.takes.map((t) => (t.fitting === 2 && t.step === 3 ? { ...t, rows: rows(22, 5, 200) } : t)) };
    const sum = summarize(s);
    expect(sum.fittings[1]).toMatchObject({ complete: false, unusable: 1, separationOk: null });
    expect(sum.reasons).toEqual([{ code: "unusable", fittings: [2], takes: 1 }]);
    // repeatability is judged on complete fittings only (1 and 3): oral 20, 19
    expect(sum.oral.n).toBe(2);
    expect(sum.met).toBe(false);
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
    expect(sum.met).toBe(false);
  });

  it("a redone take replaces the old one in the summary", () => {
    let s = session(CLEAN);
    // a bad first attempt of fitting 1 step 1 (oral read at 70), then the redo at 20
    s = { ...s, takes: s.takes.map((t) => (t.fitting === 1 && t.step === 1 ? { ...t, rows: rows(70) } : t)) };
    s = addTake(s, { ...s.takes[0], id: "redo", rows: rows(19) });
    const sum = summarize(s);
    expect(sum.fittings[0].oralMean).toBe(20);
    expect(sum.met).toBe(true);
  });

  it("criteria are adjustable: the same data passes or fails with the bar moved", () => {
    const flat = { oral: [35, 35, 35], nasal: [45, 45, 45] };
    const s = session([flat, flat, flat]);
    expect(summarize(s, { ...OLD, minSeparation: 10, maxSd: 5, minSpeechFrames: 20 }).met).toBe(true);
    expect(summarize(s, { ...OLD, minSeparation: 10.5, maxSd: 5, minSpeechFrames: 20 }).met).toBe(false);
    expect(summarize(s, { ...OLD, minSeparation: 10, maxSd: 5, minSpeechFrames: 31 }).reasons[0]).toMatchObject({ code: "unusable" });
  });

  it("says where the numbers came from: demo, device, or a mix", () => {
    expect(summarize(session(CLEAN, "demo")).source).toBe("demo");
    expect(summarize(session(CLEAN, "device")).source).toBe("device");
    expect(summarize(session(CLEAN, (f) => (f === 2 ? "device" : "demo"))).source).toBe("mixed");
    const empty = createSession("T01", DEFAULT_CONFIG, new Date(), "e");
    expect(summarize(empty).source).toBe("none");
    expect(summarize(empty).met).toBe(false);
  });
});

const SET: Criteria = { minSeparation: 20, maxRange: 3, maxSd: null, minSpeechFrames: null };

/** A new run: [oral %, nasal %] per fitting, the three takes one point apart. */
function run(values: [number, number][], criteria: Criteria = SET, extra: Partial<RawRow> = {}): LabSession {
  let s = createSession("T01", { ...DEFAULT_CONFIG, fittings: values.length, criteria }, new Date("2026-12-20T10:00:00Z"), "r1", "B");
  values.forEach(([o, n], f) => {
    for (const p of planSteps(s.config)) {
      const v = (p.type === "oral" ? o : n) + ((p.step - 1) % 3) - 1;
      s = addTake(s, { id: `f${f + 1}s${p.step}`, fitting: f + 1, step: p.step, startedAt: "2026-12-20T10:00:00.000Z", durationMs: 800, source: "device", deviceId: "PK-1", fw: "0.4", missedPackets: null, rows: rows(v).map((r) => ({ ...r, ...extra })) });
    }
  });
  return s;
}
const GOOD: [number, number][] = [[14, 52], [15, 50], [15, 51], [16, 51], [16, 50]];

describe("5 fittings × 2 sentences × 3 takes", () => {
  it("gives mean, SD and airflow per fitting and meets criteria someone has set", () => {
    const sum = summarize(run(GOOD, SET, { airflow: 7 }));
    expect(sum.fittings[0]).toMatchObject({ oralMean: 14, oralSd: 1, nasalMean: 52, nasalSd: 1, separation: 38, oralAir: 7, nasalAir: 7, complete: true, flagged: false });
    expect(sum).toMatchObject({ separationResult: "yes", repeatResult: "yes", met: true, minSeparation: 34 });
  });

  it("no airflow value is 'none', never 0", () => {
    expect(summarize(run(GOOD)).fittings[0].oralAir).toBeNull();
  });

  it("criteria nobody has set are never met", () => {
    const sum = summarize(run(GOOD, DEFAULT_CONFIG.criteria));
    expect(sum).toMatchObject({ complete: true, separationResult: "unset", repeatResult: "unset", met: false });
    expect(sum.fittings.every((f) => f.separationOk === null)).toBe(true);
    expect(summarize(run(GOOD, { ...SET, maxRange: null })).met).toBe(false);
  });

  it("waits for every fitting before judging", () => {
    const s = run(GOOD);
    const sum = summarize({ ...s, takes: s.takes.filter((t) => t.fitting < 5) });
    expect(sum).toMatchObject({ complete: false, separationResult: "wait", repeatResult: "wait", met: false });
  });

  it("flags the fitting that is far from the others", () => {
    const sum = summarize(run([[14, 52], [15, 50], [30, 38], [15, 51], [16, 50]]));
    expect(sum.fittings.filter((f) => f.flagged).map((f) => f.fitting)).toEqual([3]);
    expect(sum).toMatchObject({ separationResult: "no", repeatResult: "no", met: false });
  });

  it.each([
    ["clipped", { clip: true }],
    ["mic-missing", { nasalDb: -Infinity, oralDb: -20 }],
    ["clipped", { nasalDb: -20, oralDb: -0.5 }],
    ["mic-missing", { nasalDb: -120, oralDb: -20 }],
    ["quiet", { nasalDb: -70, oralDb: -60 }],
  ] as const)("a %s take does not count", (problem, extra) => {
    const s = run(GOOD);
    const bad = { ...s, takes: s.takes.map((t, i) => (i === 0 ? { ...t, rows: t.rows.map((r) => ({ ...r, ...extra })) } : t)) };
    expect(summarize(bad).takes[0].problem).toBe(problem);
    expect(summarize(bad).fittings[0]).toMatchObject({ complete: false, unusable: 1 });
  });

  it("goes on to the next step without a take that counts, and ends when there is none", () => {
    const s = run(GOOD);
    expect(nextOpen(s).cursor).toBeNull();
    const again = redoFitting(s, 3);
    expect(nextOpen({ ...again, cursor: { fitting: 5, step: 6 } }).cursor).toEqual({ fitting: 3, step: 1 });
    const empty = createSession("T01", DEFAULT_CONFIG, new Date(), "e");
    expect(nextOpen(empty).cursor).toEqual({ fitting: 1, step: 1 });
  });
});
