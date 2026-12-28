import { describe, expect, it } from "vitest";
import {
  activeTake,
  addTake,
  clampConfig,
  baffleError,
  confirmFitted,
  createSession,
  DEFAULT_CONFIG,
  goTo,
  needsFitting,
  normalizeTesterCode,
  planSteps,
  redoFitting,
  targetChange,
  testerCodeError,
  type NewTake,
} from "./protocol";
import type { LabConfig } from "./types";

/** The first version's order: different sentences, alternating. Saved runs still use it. */
const cfg = (fittings: number, perType: number): LabConfig => ({ fittings, perType, criteria: DEFAULT_CONFIG.criteria });

function newTake(fitting: number, step: number, extra: Partial<NewTake> = {}): NewTake {
  return {
    id: `take-${fitting}-${step}-${Math.random()}`,
    fitting,
    step,
    startedAt: "2026-12-20T10:00:00.000Z",
    durationMs: 3000,
    source: "demo",
    deviceId: null,
    fw: null,
    missedPackets: null,
    rows: [],
    ...extra,
  };
}

describe("protocol plan", () => {
  it("reads one oral sentence three times, then one nasal sentence three times", () => {
    expect(planSteps(DEFAULT_CONFIG).map((x) => `${x.step}${x.type}:${x.sentenceId}`)).toEqual(["1oral:o1", "2oral:o1", "3oral:o1", "4nasal:n1", "5nasal:n1", "6nasal:n1"]);
    expect(planSteps({ ...DEFAULT_CONFIG, sentences: { oral: "o4", nasal: "n2" } }).map((x) => x.sentenceId)).toEqual(["o4", "o4", "o4", "n2", "n2", "n2"]);
  });

  it("a run saved without a plan keeps the first version's alternating order", () => {
    expect(planSteps({ perType: 3 })).toEqual([
      { step: 1, sentenceId: "o1", type: "oral" },
      { step: 2, sentenceId: "n1", type: "nasal" },
      { step: 3, sentenceId: "o2", type: "oral" },
      { step: 4, sentenceId: "n2", type: "nasal" },
      { step: 5, sentenceId: "o3", type: "oral" },
      { step: 6, sentenceId: "n3", type: "nasal" },
    ]);
  });

  it("defaults to 5 fittings × 2 sentences × 3 takes, with every criterion empty", () => {
    expect(DEFAULT_CONFIG).toMatchObject({ fittings: 5, perType: 3, plan: "blocks" });
    expect(Object.values(DEFAULT_CONFIG.criteria)).toEqual([null, null, null, null]);
  });

  it("an empty, missing or broken criterion stays empty: never 0, never a number of ours", () => {
    const junk = { minSeparation: null, maxRange: "", minSpeechFrames: Number.NaN } as unknown as LabConfig["criteria"];
    expect(clampConfig({ ...DEFAULT_CONFIG, criteria: junk }).criteria).toEqual({ minSeparation: null, maxRange: null, maxSd: null, minSpeechFrames: null });
  });

  it("falls back to a known sentence of the right type", () => {
    expect(clampConfig({ ...DEFAULT_CONFIG, sentences: { oral: "n1", nasal: "zz" } }).sentences).toEqual({ oral: "o1", nasal: "n1" });
  });

  it("keeps fittings in 2–10 and sentences per type in 1–(sentences shipped); junk falls back to defaults", () => {
    expect(clampConfig(cfg(1, 3)).fittings).toBe(2);
    expect(clampConfig(cfg(11, 3)).fittings).toBe(10);
    expect(clampConfig(cfg(4.6, 3)).fittings).toBe(5);
    expect(clampConfig(cfg(3, 0)).perType).toBe(1);
    expect(clampConfig(cfg(3, 99)).perType).toBe(8);
    expect(clampConfig(cfg(Number.NaN, Number.NaN))).toMatchObject({ fittings: 5, perType: 3 });
    const c = clampConfig({ ...DEFAULT_CONFIG, criteria: { minSeparation: -5, maxRange: 3.5, maxSd: Number.NaN, minSpeechFrames: 2.4 } });
    expect(c.criteria).toEqual({ minSeparation: 0, maxRange: 3.5, maxSd: null, minSpeechFrames: 2 });
  });
});

describe("tester code (a code, never a name)", () => {
  it("accepts short letter/digit codes and normalises case and spaces", () => {
    expect(testerCodeError("T01")).toBeNull();
    expect(testerCodeError("team-a_2")).toBeNull();
    expect(normalizeTesterCode("  t01 ")).toBe("T01");
  });

  it("rejects empty, too long, Thai text (likely a name) and spaces inside", () => {
    expect(testerCodeError("")).not.toBeNull();
    expect(testerCodeError("ABCDEFGHIJKLM")).not.toBeNull();
    expect(testerCodeError("สมชาย")).not.toBeNull();
    expect(testerCodeError("T 01")).not.toBeNull();
  });
});

describe("session flow", () => {
  it("starts at fitting 1, step 1, with the device not yet confirmed on", () => {
    const s = createSession("t01", cfg(3, 3), new Date("2026-12-20T10:00:00Z"), "sess-1");
    expect(s).toMatchObject({ id: "sess-1", testerCode: "T01", cursor: { fitting: 1, step: 1 }, fitted: 0, takes: [] });
    expect(s.createdAt).toBe("2026-12-20T10:00:00.000Z");
  });

  it("records the device being put on per fitting (never backwards)", () => {
    let s = createSession("T01", cfg(3, 1), new Date(), "s");
    s = confirmFitted(s, 1);
    expect(s.fitted).toBe(1);
    s = confirmFitted(s, 2);
    s = confirmFitted(s, 1);
    expect(s.fitted).toBe(2);
  });

  it("goTo jumps to an existing step only", () => {
    const s = createSession("T01", cfg(2, 2), new Date(), "s");
    expect(goTo(s, 2, 3).cursor).toEqual({ fitting: 2, step: 3 });
    expect(goTo(s, 3, 1).cursor).toEqual({ fitting: 1, step: 1 });
    expect(goTo(s, 1, 5).cursor).toEqual({ fitting: 1, step: 1 });
  });

  it("stores a take with the planned sentence, attempt 1", () => {
    let s = createSession("T01", cfg(2, 2), new Date(), "s");
    s = addTake(s, newTake(1, 2));
    expect(s.takes).toHaveLength(1);
    expect(s.takes[0]).toMatchObject({ fitting: 1, step: 2, sentenceId: "n1", sentenceType: "nasal", attempt: 1, superseded: false });
  });

  it("a redo keeps the old take for the CSV but marks it superseded; only the new one is active", () => {
    let s = createSession("T01", cfg(2, 2), new Date(), "s");
    s = addTake(s, newTake(1, 1, { id: "first" }));
    s = addTake(s, newTake(1, 2, { id: "other" }));
    s = addTake(s, newTake(1, 1, { id: "redo" }));
    expect(s.takes.map((t) => [t.id, t.attempt, t.superseded])).toEqual([
      ["first", 1, true],
      ["other", 1, false],
      ["redo", 2, false],
    ]);
    expect(activeTake(s, 1, 1)?.id).toBe("redo");
    expect(activeTake(s, 2, 1)).toBeNull();
  });

  it("ignores a take for a step outside the plan", () => {
    const s = createSession("T01", cfg(2, 1), new Date(), "s");
    expect(addTake(s, newTake(3, 1)).takes).toHaveLength(0);
    expect(addTake(s, newTake(1, 3)).takes).toHaveLength(0);
  });
});

describe("one run belongs to one device, firmware and baffle", () => {
  const run = (baffle = "b") => createSession("T01", DEFAULT_CONFIG, new Date(), "s", baffle);
  const dev = { source: "device", deviceId: "PK-1", fw: "0.4" } as const;

  it("keeps the baffle version typed by the tester; empty = not stated", () => {
    expect(run().baffle).toBe("B");
    expect(run(" ").baffle).toBeNull();
    expect(baffleError("")).toBeNull();
    expect(baffleError("B-2")).toBeNull();
    expect(baffleError("รุ่นสอง")).not.toBeNull();
  });

  it("locks source, device and firmware at the first take and refuses a take from anything else", () => {
    const s = addTake(run(), newTake(1, 1, dev));
    expect(s.target).toEqual(dev);
    expect(targetChange(run(), dev)).toBeNull();
    expect(targetChange(s, dev)).toBeNull();
    expect(targetChange(s, { ...dev, source: "demo" })).toBe("source");
    expect(targetChange(s, { ...dev, deviceId: "PK-2" })).toBe("device");
    expect(targetChange(s, { ...dev, fw: null })).toBe("fw");
    for (const other of [{ ...dev, source: "demo" as const }, { ...dev, deviceId: "PK-2" }, { ...dev, fw: "0.5" }]) {
      expect(addTake(s, newTake(1, 2, other)).takes).toHaveLength(1);
    }
  });

  it("refuses a take whose device changed halfway", () => {
    const rows = [
      { t: 0, nasalPercent: 20, speechDetected: true, deviceId: "PK-2" },
      { t: 20, nasalPercent: 20, speechDetected: true, deviceId: "PK-1" },
    ];
    expect(addTake(run(), newTake(1, 1, { ...dev, rows })).takes).toHaveLength(0);
  });

  it("doing a fitting again keeps its old takes and asks for the device to be put on again", () => {
    let s = confirmFitted(confirmFitted(run(), 1), 2);
    s = addTake(addTake(s, newTake(1, 1, { ...dev, id: "a" })), newTake(2, 1, { ...dev, id: "b" }));
    s = redoFitting(s, 1);
    expect(s.takes.map((t) => [t.id, t.superseded])).toEqual([["a", true], ["b", false]]);
    expect(s.cursor).toEqual({ fitting: 1, step: 1 });
    expect(needsFitting(s)).toBe(true);
    s = confirmFitted(s, 1);
    expect(needsFitting(s)).toBe(false);
    expect(addTake(s, newTake(1, 1, dev)).takes.at(-1)?.attempt).toBe(2);
  });
});
