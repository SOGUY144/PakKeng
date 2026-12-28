import { describe, expect, it } from "vitest";
import { addTake, createSession, DEFAULT_CONFIG } from "./protocol";
import { clearSession, LAB_STORAGE_KEY, loadSession, parseSession, saveSession, serializeSession, type KeyValueStore } from "./storage";
import oldRun from "./fixtures/session-v1-3x3.json?raw";
import { planSteps } from "./protocol";
import { summarize } from "./summary";
import type { LabSession } from "./types";

function fakeStore(initial: Record<string, string> = {}, failWrites = false): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error("QuotaExceededError");
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

function sample(): LabSession {
  const s = createSession("T01", DEFAULT_CONFIG, new Date("2026-12-20T10:00:00Z"), "sess-1");
  return addTake(s, {
    id: "take-1",
    fitting: 1,
    step: 1,
    startedAt: "2026-12-20T10:00:01.000Z",
    durationMs: 900,
    source: "demo",
    deviceId: null,
    fw: null,
    missedPackets: null,
    rows: [
      { t: 0, nasalPercent: 0, speechDetected: true, nasalDb: -Infinity, oralDb: -22.1, clip: false },
      { t: 20, nasalPercent: 21.5, speechDetected: true, nasalDb: -30, oralDb: -21 },
    ],
  });
}

describe("lab storage — its own key, never mixed with child data", () => {
  it("uses a key outside the child-data namespace", () => {
    expect(LAB_STORAGE_KEY.startsWith("nasal-trainer-demo")).toBe(false);
  });

  it("round-trips a session, keeping -Infinity (dead channel) exactly", () => {
    const back = parseSession(serializeSession(sample()));
    expect(back).toEqual(sample());
    expect(back?.takes[0].rows[0].nasalDb).toBe(-Infinity);
  });

  it("writes and clears only its own key", () => {
    const kv = fakeStore({ "nasal-trainer-demo:v1": "child data" });
    expect(saveSession(kv, sample())).toBe(true);
    expect(Object.keys(kv.data).sort()).toEqual([LAB_STORAGE_KEY, "nasal-trainer-demo:v1"].sort());
    expect(loadSession(kv)?.id).toBe("sess-1");
    clearSession(kv);
    expect(kv.data).toEqual({ "nasal-trainer-demo:v1": "child data" });
    expect(loadSession(kv)).toBeNull();
  });

  it("reports a failed write (storage full) instead of throwing", () => {
    expect(saveSession(fakeStore({}, true), sample())).toBe(false);
  });

  it("works without any storage (private mode): nothing saved, nothing loaded", () => {
    expect(saveSession(null, sample())).toBe(false);
    expect(loadSession(null)).toBeNull();
    expect(() => clearSession(null)).not.toThrow();
  });

  it("refuses broken or foreign data instead of crashing", () => {
    expect(parseSession(null)).toBeNull();
    expect(parseSession("{not json")).toBeNull();
    expect(parseSession(JSON.stringify({ version: 2 }))).toBeNull();
    expect(parseSession(JSON.stringify({ ...JSON.parse(serializeSession(sample())), takes: "x" }))).toBeNull();
  });

  it("clamps an out-of-range saved config back into the allowed range", () => {
    const raw = JSON.parse(serializeSession(sample()));
    raw.config.fittings = 50;
    expect(parseSession(JSON.stringify(raw))?.config.fittings).toBe(10);
  });

  it("keeps empty criteria empty and the device lock through a save", () => {
    const back = parseSession(serializeSession(sample()));
    expect(back?.config.criteria).toEqual({ minSeparation: null, maxRange: null, maxSd: null, minSpeechFrames: null });
    expect(back?.target).toEqual({ source: "demo", deviceId: null, fw: null });
  });

  it("opens a run saved by the first version with its own order, criteria and numbers", () => {
    const s = parseSession(oldRun) as LabSession;
    expect(s.config).toMatchObject({ fittings: 3, perType: 3, criteria: { minSeparation: 20, maxSd: 5, minSpeechFrames: 20 } });
    expect(s.config.plan).toBeUndefined();
    expect(s.takes).toHaveLength(13);
    const plan = planSteps(s.config);
    expect(s.takes.every((t) => plan[t.step - 1].sentenceId === t.sentenceId)).toBe(true);
    const sum = summarize(s);
    expect(sum.fittings.map((f) => f.complete)).toEqual([true, true, false]);
    expect(sum.met).toBe(false);
    expect(parseSession(serializeSession(s))).toEqual(s);
  });
});
