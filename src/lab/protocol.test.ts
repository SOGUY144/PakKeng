import { describe, expect, it } from "vitest";
import {
  activeTake,
  addTake,
  advance,
  clampConfig,
  confirmFitted,
  createSession,
  DEFAULT_CONFIG,
  goTo,
  normalizeTesterCode,
  planSteps,
  testerCodeError,
  type NewTake,
} from "./protocol";
import type { LabConfig } from "./types";

const cfg = (fittings: number, perType: number): LabConfig => ({ ...DEFAULT_CONFIG, fittings, perType });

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
  it("alternates oral and nasal sentences inside a fitting, k of each", () => {
    expect(planSteps(3)).toEqual([
      { step: 1, sentenceId: "o1", type: "oral" },
      { step: 2, sentenceId: "n1", type: "nasal" },
      { step: 3, sentenceId: "o2", type: "oral" },
      { step: 4, sentenceId: "n2", type: "nasal" },
      { step: 5, sentenceId: "o3", type: "oral" },
      { step: 6, sentenceId: "n3", type: "nasal" },
    ]);
  });

  it("defaults to 3 fittings × 3 sentences of each type", () => {
    expect(DEFAULT_CONFIG.fittings).toBe(3);
    expect(DEFAULT_CONFIG.perType).toBe(3);
  });

  it("keeps fittings in 2–10 and sentences per type in 1–(sentences shipped); junk falls back to defaults", () => {
    expect(clampConfig(cfg(1, 3)).fittings).toBe(2);
    expect(clampConfig(cfg(11, 3)).fittings).toBe(10);
    expect(clampConfig(cfg(4.6, 3)).fittings).toBe(5);
    expect(clampConfig(cfg(3, 0)).perType).toBe(1);
    expect(clampConfig(cfg(3, 99)).perType).toBe(8);
    expect(clampConfig(cfg(Number.NaN, Number.NaN))).toMatchObject({ fittings: 3, perType: 3 });
    const c = clampConfig({ ...DEFAULT_CONFIG, criteria: { minSeparation: -5, maxSd: Number.NaN, minSpeechFrames: 2.4 } });
    expect(c.criteria).toEqual({ minSeparation: 0, maxSd: DEFAULT_CONFIG.criteria.maxSd, minSpeechFrames: 2 });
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

  it("walks every step of a fitting, then the next fitting, then ends (cursor null)", () => {
    let s = createSession("T01", cfg(2, 1), new Date(), "s");
    const seen: string[] = [];
    while (s.cursor) {
      seen.push(`${s.cursor.fitting}.${s.cursor.step}`);
      s = advance(s);
    }
    expect(seen).toEqual(["1.1", "1.2", "2.1", "2.2"]);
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
