import { describe, expect, it } from "vitest";
import {
  createInMemoryVoiceRegistry,
  createWordFlow,
  homeLevelIds,
  newLevelGate,
  pickWeeklyClips,
  reduceLevelGate,
  trailingNotPassed,
  type AttemptRecord,
  type ClinicianAlert,
  type ClipSource,
  type FlowEvent,
  type LessonItemRef,
  type UtteranceValues,
} from "./index";

// Stand-ins for #7 (word bank), #8 (storage) and #2 (values). Mock data only.
const BANK: Record<string, LessonItemRef & { levelId: string; easier: string | null }> = {
  "w-pla": { id: "w-pla", word: "ปลา", resonance: "oral", threshold: { maxNasalance: 30 }, levelId: "L2", easier: "s-pa" },
  "s-pa": { id: "s-pa", word: "ปา", resonance: "oral", threshold: { maxNasalance: 25 }, levelId: "L1", easier: null },
};
const ORAL: UtteranceValues = { nasalance: 15, levels: { oralDb: -30, nasalDb: -45 }, loudEnough: true };
const T0 = Date.UTC(2026, 11, 22, 9, 0, 0);

describe("lesson flow end to end (mock data)", () => {
  it("gate → example voice → attempts → step-back alert → records → weekly clips", () => {
    // Therapist opens L2 (ปลา) for home after listening to the first clinic recordings.
    const ST = "ST-01";
    let gate = newLevelGate("C-TEST-01", "L2");
    for (const a of [
      { type: "openForClinic", by: ST, at: "2026-12-21T09:00:00.000Z" },
      { type: "submitForReview", clipIds: ["c1", "c2", "c3"], at: "2026-12-21T09:10:00.000Z" },
      { type: "markListened", clipId: "c1", by: ST, at: "2026-12-21T09:11:00.000Z" },
      { type: "markListened", clipId: "c2", by: ST, at: "2026-12-21T09:12:00.000Z" },
      { type: "markListened", clipId: "c3", by: ST, at: "2026-12-21T09:13:00.000Z" },
      { type: "approveHome", by: ST, at: "2026-12-21T09:15:00.000Z" },
    ] as const) {
      const r = reduceLevelGate(gate, a);
      expect(r.rejected).toBeNull();
      gate = r.gate;
    }
    expect(homeLevelIds([gate], "C-TEST-01").has(BANK["w-pla"].levelId)).toBe(true);

    // Example voice: an approved adult voice for ปลา, TTS (flagged) for ปา.
    const voices = createInMemoryVoiceRegistry([
      { id: "v1", word: "ปลา", kind: "approvedHuman", speaker: "adult", audioRef: "audio/pla.m4a", approvedBy: ST, recordedAt: "2026-12-01T00:00:00.000Z" },
    ]);

    const store: AttemptRecord[] = [];
    const raised: ClinicianAlert[] = [];
    let t = T0;
    const flow = createWordFlow("w-pla", {
      childId: "C-TEST-01",
      deviceId: "DEV-MOCK-1",
      source: "mock",
      item: (id) => BANK[id],
      easierItem: (id) => BANK[id]?.easier ?? null,
      example: (w, c) => voices.choose(w, c),
      now: () => (t += 1000),
      sink: { write: (r) => void store.push(r) },
      alerts: { alert: (a) => void raised.push(a) },
    });
    expect(flow.state.example).toMatchObject({ kind: "approvedHuman", aiWarning: null });

    const attempt = (k: number, values: UtteranceValues = ORAL): FlowEvent => ({
      type: "attempt",
      attempt: { values, startedAt: T0 + k * 60_000, endedAt: T0 + k * 60_000 + 700, seq: { first: k * 100, last: k * 100 + 20 }, audioRef: `clip-${k}`, liveVisual: true },
    });
    const script: FlowEvent[] = [
      { type: "demoDone" },
      attempt(1, { ...ORAL, nasalance: 45 }),
      { type: "rate", rating: "like" },
      { type: "hintDone" },
      { type: "replayDone" },
      attempt(2),
      { type: "rate", rating: "notLike" },
      { type: "hintDone" },
      { type: "replayDone" },
      attempt(3, { ...ORAL, nasalance: 33 }),
      { type: "noRating" },
    ];
    for (const e of script) flow.send(e);
    expect(flow.state.phase).toBe("stepBack");
    expect(raised).toEqual([expect.objectContaining({ itemId: "w-pla", toItemId: "s-pa", streak: 3 })]);

    flow.send({ type: "stepBackDone" });
    expect(flow.state.item.id).toBe("s-pa");
    expect(flow.state.example).toMatchObject({ kind: "tts", aiWarning: "เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน" });
    flow.send({ type: "demoDone" });
    flow.send(attempt(4));
    flow.send({ type: "rate", rating: "like" });
    expect(flow.state.phase).toBe("celebrate");
    flow.send({ type: "celebrateDone" });
    expect(flow.state).toMatchObject({ phase: "done", outcome: "passed" });

    expect(store.map((r) => [r.itemId, r.outcome, r.exampleKind])).toEqual([
      ["w-pla", "notYet", "approvedHuman"],
      ["w-pla", "notYet", "approvedHuman"],
      ["w-pla", "notYet", "approvedHuman"],
      ["s-pa", "pass", "tts"],
    ]);
    // the step-back reset the count: coming back to ปลา next time does not step back on the first miss
    expect(store.map((r) => r.streakAfter)).toEqual([1, 2, 0, 0]);
    expect(trailingNotPassed(store, "w-pla")).toBe(0);
    expect(trailingNotPassed(store, "s-pa")).toBe(0);

    // The stored records feed the weekly pick directly (AttemptRecord satisfies ClipSource). This run is mock data,
    // which the pick leaves out by default.
    const sources: ClipSource[] = store;
    expect(pickWeeklyClips(sources, { seed: 1 }).clips).toEqual([]);
    const week = pickWeeklyClips(sources, { seed: 1, childId: "C-TEST-01", includeMock: true, newlyOpened: { "w-pla": gate.approvedAt as string } });
    expect(week.clips.length).toBeLessThanOrEqual(5);
    expect(week.clips.map((c) => [c.recordId, c.reason])).toEqual([
      [store[0].id, "firstAttemptNewWord"],
      [store[1].id, "parentNotLike"],
      [store[2].id, "nearThreshold"],
      [store[3].id, "control"],
    ]);
    expect(week.clips[2].alsoMatches).toEqual(["firstAttemptNewWord", "stepBack"]);
  });
});
