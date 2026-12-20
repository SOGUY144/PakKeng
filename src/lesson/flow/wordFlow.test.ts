import { describe, expect, it, vi } from "vitest";
import { mulberry32 } from "./random";
import type { AttemptRecord, ClinicianAlert, ExampleChoice, LessonItemRef, UtteranceValues } from "./types";
import {
  ACCEPTED_EVENTS,
  createWordFlow,
  startWordFlow,
  stepWordFlow,
  trailingNotPassed,
  type CapturedAttempt,
  type FlowContext,
  type FlowEffect,
  type FlowEvent,
  type FlowPhase,
  type WordFlowState,
} from "./wordFlow";

const ITEMS: Record<string, LessonItemRef> = {
  "w-pla": { id: "w-pla", word: "ปลา", resonance: "oral", threshold: { maxNasalance: 30, maxAirflow: 0.2 } },
  "s-pa": { id: "s-pa", word: "ปา", resonance: "oral", threshold: { maxNasalance: 25 } },
  "w-ma": { id: "w-ma", word: "มา", resonance: "nasal", threshold: { maxNasalance: 100, minNasalance: 45 } },
};
const EASIER: Record<string, string> = { "w-pla": "s-pa" };

const TTS = (word: string): ExampleChoice => ({ kind: "tts", word, audioRef: null, entryId: null, aiWarning: "เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน" });

function ctx(over: Partial<FlowContext> = {}): FlowContext {
  return {
    childId: "C-TEST-01",
    deviceId: "DEV-MOCK-1",
    source: "mock",
    item: (id) => ITEMS[id],
    easierItem: (id) => EASIER[id] ?? null,
    example: (word) => TTS(word),
    ...over,
  };
}

const GOOD: UtteranceValues = { nasalance: 18, levels: { oralDb: -28, nasalDb: -42 }, loudEnough: true, airflow: 0.05 };
const T0 = Date.UTC(2026, 11, 21, 9, 0, 0);

function captured(values: UtteranceValues = GOOD, startedAt = T0, over: Partial<CapturedAttempt> = {}): CapturedAttempt {
  return { values, startedAt, endedAt: startedAt + 800, seq: { first: 100, last: 132 }, audioRef: `clip-${startedAt}`, liveVisual: true, ...over };
}

interface Run {
  state: WordFlowState;
  effects: FlowEffect[];
  ignored: number;
}

/** Feed events at one-second steps from T0 and collect every effect. */
function run(events: FlowEvent[], c: FlowContext = ctx(), start: WordFlowState = startWordFlow("w-pla", c)): Run {
  let state = start;
  const effects: FlowEffect[] = [];
  let ignored = 0;
  events.forEach((e, i) => {
    const r = stepWordFlow(state, e, T0 + (i + 1) * 1000, c);
    state = r.state;
    effects.push(...r.effects);
    if (r.ignored) ignored += 1;
  });
  return { state, effects, ignored };
}

const records = (r: Run): AttemptRecord[] => r.effects.flatMap((e) => (e.type === "record" ? [e.record] : []));
const alerts = (r: Run): ClinicianAlert[] => r.effects.flatMap((e) => (e.type === "alert" ? [e.alert] : []));

/** One full not-yet loop: speak, parent says not like the example, hint, model replays, back to the child's turn. */
const notYetLoop = (t: number): FlowEvent[] => [
  { type: "attempt", attempt: captured(GOOD, t) },
  { type: "rate", rating: "notLike" },
  { type: "hintDone" },
  { type: "replayDone" },
];

describe("per-word flow: model → child → judge → celebrate | hint → replay → retry", () => {
  it("starts with the character modelling the word once, with the right airflow picture and the example voice", () => {
    const s = startWordFlow("w-pla", ctx());
    expect(s.phase).toBe("modelDemo");
    expect(s.item.word).toBe("ปลา");
    expect(s.item.resonance).toBe("oral");
    expect(s.example?.kind).toBe("tts");
    expect(s.attemptNo).toBe(0);
  });

  it("refuses an unknown item up front (a configuration bug, not a child's dead end)", () => {
    expect(() => startWordFlow("nope", ctx())).toThrow(/unknown lesson item/);
  });

  it("passes and celebrates only when the parent said like the example AND the values are inside the threshold", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "like" }]);
    expect(r.state.phase).toBe("celebrate");
    const done = run([{ type: "celebrateDone" }], ctx(), r.state);
    expect(done.state.phase).toBe("done");
    expect(done.state.outcome).toBe("passed");
    const [rec] = records(r);
    expect(rec.outcome).toBe("pass");
    expect(rec.pass).toMatchObject({ values: true, word: true, full: true, valuesOnly: false });
  });

  it("waits for the parent after the child speaks (the child's live turn comes first)", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }]);
    expect(r.state.phase).toBe("awaitRating");
    expect(records(r)).toHaveLength(0);
  });

  it("a not-yet shows a hint, the model says the word again, then the child retries", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "notLike" }]);
    expect(r.state.phase).toBe("hint");
    expect(r.state.hint).toEqual({ primary: "parentNotLike", reasons: ["parentNotLike"] });
    const replay = run([{ type: "hintDone" }], ctx(), r.state);
    expect(replay.state.phase).toBe("modelReplay");
    const retry = run([{ type: "replayDone" }], ctx(), replay.state);
    expect(retry.state.phase).toBe("childTurn");
    expect(retry.state.hint).toBeNull();
    expect(retry.state.notPassedStreak).toBe(1);
  });

  it.each([
    ["nasal resonance high", { ...GOOD, nasalance: 60 }, "like", "nasalResonanceHigh"],
    ["nasal air leak", { ...GOOD, airflow: 0.6 }, "like", "nasalAirLeak"],
    ["too quiet", { ...GOOD, loudEnough: false }, "like", "tooQuiet"],
    ["parent said not like the example", GOOD, "notLike", "parentNotLike"],
  ] as const)("the hint says which part: %s", (_label, values, rating, primary) => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured(values) }, { type: "rate", rating }]);
    expect(r.state.phase).toBe("hint");
    expect(r.state.hint?.primary).toBe(primary);
    expect(records(r)[0].cueShown.hint).toBe(primary);
  });

  it("never fails ปลา said as ปา: the parent's 'heard as ปา' turns not-like into a pass", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "notLike", heardAs: "ปา" }]);
    expect(r.state.phase).toBe("celebrate");
    expect(records(r)[0].pass.clusterDropped).toBe(true);
    expect(records(r)[0].heardAs).toBe("ปา");
  });
});

describe("no parent rating = values-only, never a full pass", () => {
  it("good values without a rating end the word as values-only (no celebration, not counted as passed)", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "noRating" }]);
    expect(r.state.phase).toBe("valuesOnlyAck");
    const [rec] = records(r);
    expect(rec.rating).toBeNull();
    expect(rec.ratedAt).toBeNull();
    expect(rec.outcome).toBe("valuesOnly");
    expect(rec.pass).toMatchObject({ values: true, word: null, full: false, valuesOnly: true });
    const end = run([{ type: "ackDone" }], ctx(), r.state);
    expect(end.state).toMatchObject({ phase: "done", outcome: "valuesOnly" });
  });

  it("a values-only attempt neither counts toward nor resets the not-passed streak", () => {
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), { type: "attempt", attempt: captured() }, { type: "noRating" }]);
    expect(r.state.phase).toBe("valuesOnlyAck");
    expect(r.state.notPassedStreak).toBe(1);
  });

  it("without a rating, values outside the threshold are still a not-yet with the value hint", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured({ ...GOOD, nasalance: 70 }) }, { type: "noRating" }]);
    expect(r.state.phase).toBe("hint");
    expect(r.state.hint?.primary).toBe("nasalResonanceHigh");
    expect(r.state.notPassedStreak).toBe(1);
  });

  it("parent-absent mode judges right after the attempt, as values-only", () => {
    const c = ctx({ config: { parentRating: "absent" } });
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }], c, startWordFlow("w-pla", c));
    expect(r.state.phase).toBe("valuesOnlyAck");
    expect(records(r)[0].pass.full).toBe(false);
  });
});

describe("3 not-passed in a row on the same item → step back to an easier item + clinician alert", () => {
  it("steps back after the third not-yet, alerts the therapist, and restarts with the easier item's model", () => {
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), ...notYetLoop(T0 + 10), { type: "attempt", attempt: captured(GOOD, T0 + 20) }, { type: "rate", rating: "notLike" }]);
    expect(r.state.phase).toBe("stepBack");
    expect(r.state.stepBackTo).toBe("s-pa");
    const al = alerts(r);
    expect(al).toHaveLength(1);
    expect(al[0]).toEqual({
      kind: "stepBack",
      childId: "C-TEST-01",
      source: "mock",
      itemId: "w-pla",
      toItemId: "s-pa",
      reason: "notPassedInARow",
      streak: 3,
      at: new Date(T0 + 11_000).toISOString(), // the 11th event of the script (the third rating)
    });
    const recs = records(r);
    expect(recs.map((x) => x.stepBack)).toEqual([false, false, true]);
    expect(recs[2].cueShown.hint).toBeNull(); // the step-back message replaces the hint
    const next = run([{ type: "stepBackDone" }], ctx(), r.state);
    expect(next.state).toMatchObject({ phase: "modelDemo", attemptNo: 0, notPassedStreak: 0, hint: null, stepBackTo: null });
    expect(next.state.item.id).toBe("s-pa");
    expect(next.state.example?.word).toBe("ปา");
    expect(next.state.startItemId).toBe("w-pla");
  });

  it("counts unrated attempts whose values are outside the threshold", () => {
    const leak = { ...GOOD, airflow: 0.9 };
    const loop = (t: number): FlowEvent[] => [{ type: "attempt", attempt: captured(leak, t) }, { type: "noRating" }, { type: "hintDone" }, { type: "replayDone" }];
    const r = run([{ type: "demoDone" }, ...loop(T0), ...loop(T0 + 1), { type: "attempt", attempt: captured(leak, T0 + 2) }, { type: "noRating" }]);
    expect(r.state.phase).toBe("stepBack");
  });

  it("never counts unusable signals (too quiet, clipped, lost): recorded, a cue, another go, no rating asked", () => {
    const quiet = { ...GOOD, loudEnough: false };
    const clipped = { ...GOOD, clipped: true };
    const lost = { ...GOOD, nasalance: null };
    const loop = (v: UtteranceValues, t: number): FlowEvent[] => [{ type: "attempt", attempt: captured(v, t) }, { type: "hintDone" }, { type: "replayDone" }];
    const r = run([{ type: "demoDone" }, ...loop(quiet, T0), ...loop(clipped, T0 + 1), ...loop(lost, T0 + 2), { type: "attempt", attempt: captured(quiet, T0 + 3) }]);
    expect(r.state.phase).toBe("hint");
    expect(r.state.hint?.primary).toBe("tooQuiet");
    expect(r.state.notPassedStreak).toBe(0);
    expect(alerts(r)).toEqual([]);
    expect(records(r).map((x) => [x.outcome, x.reasons[0], x.streakAfter, x.rating, x.cueShown.hint])).toEqual([
      ["unusable", "tooQuiet", 0, null, "tooQuiet"],
      ["unusable", "tooLoud", 0, null, "tooLoud"],
      ["unusable", "noSignal", 0, null, "noSignal"],
      ["unusable", "tooQuiet", 0, null, "tooQuiet"],
    ]);
  });

  it("an unusable attempt does not break a run of not-yets either", () => {
    const r = run([
      { type: "demoDone" },
      ...notYetLoop(T0),
      { type: "attempt", attempt: captured({ ...GOOD, loudEnough: false }, T0 + 1) },
      { type: "hintDone" },
      { type: "replayDone" },
      ...notYetLoop(T0 + 2),
      { type: "attempt", attempt: captured(GOOD, T0 + 3) },
      { type: "rate", rating: "notLike" },
    ]);
    expect(r.state.phase).toBe("stepBack");
  });

  it("continues a streak carried over from earlier sessions (initialStreak from stored records)", () => {
    const c = ctx();
    const s = startWordFlow("w-pla", c, { initialStreak: 2 });
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "notLike" }], c, s);
    expect(r.state.phase).toBe("stepBack");
    expect(alerts(r)[0].streak).toBe(3);
  });

  it("with no easier item, still alerts the therapist and keeps the child trying (hint → replay), never a lock", () => {
    const c = ctx();
    const s = startWordFlow("s-pa", c);
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), ...notYetLoop(T0 + 1), { type: "attempt", attempt: captured(GOOD, T0 + 2) }, { type: "rate", rating: "notLike" }], c, s);
    expect(r.state.phase).toBe("hint");
    expect(r.state.notPassedStreak).toBe(0);
    expect(alerts(r)).toEqual([expect.objectContaining({ itemId: "s-pa", toItemId: null, streak: 3 })]);
    expect(records(r)[2]).toMatchObject({ stepBack: false, cueShown: { hint: "parentNotLike" } });
    // three more not-yets alert again
    const more = run([{ type: "hintDone" }, { type: "replayDone" }, ...notYetLoop(T0 + 3), ...notYetLoop(T0 + 4), { type: "attempt", attempt: captured(GOOD, T0 + 5) }, { type: "rate", rating: "notLike" }], c, r.state);
    expect(alerts(more)).toHaveLength(1);
  });

  it("treats an easier item that is unknown or the same item as no easier item", () => {
    for (const easier of ["ghost", "w-pla"]) {
      const c = ctx({ easierItem: () => easier });
      const s = startWordFlow("w-pla", c, { initialStreak: 2 });
      const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "notLike" }], c, s);
      expect(r.state.phase).toBe("hint");
      expect(alerts(r)[0].toItemId).toBeNull();
    }
  });

  it("the step-back count is configurable (prototype default 3)", () => {
    const c = ctx({ config: { stepBackAfter: 2 } });
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), { type: "attempt", attempt: captured(GOOD, T0 + 1) }, { type: "rate", rating: "notLike" }], c, startWordFlow("w-pla", c));
    expect(r.state.phase).toBe("stepBack");
  });
});

describe("never a dead-end lock", () => {
  const ALL_EVENTS: FlowEvent[] = [
    { type: "demoDone" },
    { type: "attempt", attempt: captured() },
    { type: "silence" },
    { type: "rate", rating: "like" },
    { type: "rate", rating: "notLike" },
    { type: "noRating" },
    { type: "hintDone" },
    { type: "replayDone" },
    { type: "celebrateDone" },
    { type: "ackDone" },
    { type: "stepBackDone" },
    { type: "skip" },
  ];

  it("every phase but done accepts skip and at least one way forward", () => {
    for (const [phase, accepted] of Object.entries(ACCEPTED_EVENTS) as [FlowPhase, readonly FlowEvent["type"][]][]) {
      if (phase === "done") expect(accepted).toEqual([]);
      else {
        expect(accepted).toContain("skip");
        expect(accepted.filter((t) => t !== "skip").length).toBeGreaterThan(0);
      }
    }
  });

  it("silence on the child's turn replays the model (no record, no streak)", () => {
    const r = run([{ type: "demoDone" }, { type: "silence" }]);
    expect(r.state.phase).toBe("modelReplay");
    expect(r.effects).toEqual([]);
    expect(r.state.notPassedStreak).toBe(0);
  });

  it("skip ends the word from any phase; an attempt waiting for a rating is still recorded (unrated)", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "skip" }]);
    expect(r.state).toMatchObject({ phase: "done", outcome: "skipped" });
    expect(records(r)).toHaveLength(1);
    expect(records(r)[0]).toMatchObject({ rating: null, outcome: "valuesOnly", closedBy: "skip" });
    expect(alerts(r)).toEqual([]);
  });

  it("a skipped attempt with values outside the threshold is recorded but never counted, now or next session", () => {
    const c = ctx();
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), { type: "attempt", attempt: captured({ ...GOOD, nasalance: 70 }, T0 + 1) }, { type: "skip" }], c, startWordFlow("w-pla", c, { initialStreak: 1 }));
    const recs = records(r);
    expect(recs.map((x) => [x.outcome, x.closedBy, x.streakAfter])).toEqual([
      ["notYet", "judged", 2],
      ["notYet", "skip", 2],
    ]);
    expect(alerts(r)).toEqual([]);
    expect(trailingNotPassed(recs, "w-pla")).toBe(2);
  });

  it("the child speaking again before the parent answers records the first attempt unrated and waits on the new one", () => {
    const r = run([
      { type: "demoDone" },
      { type: "attempt", attempt: captured(GOOD, T0) },
      { type: "attempt", attempt: captured({ ...GOOD, nasalance: 22 }, T0 + 1) },
      { type: "rate", rating: "like" },
    ]);
    expect(r.state.phase).toBe("celebrate");
    const recs = records(r);
    expect(recs.map((x) => [x.attemptNo, x.closedBy, x.rating, x.nasalance])).toEqual([
      [1, "newAttempt", null, 18],
      [2, "judged", "like", 22],
    ]);
    expect(new Set(recs.map((x) => x.id)).size).toBe(2);
  });

  it("ignores events that do not belong to the phase (e.g. the child speaking while the character models)", () => {
    const s = startWordFlow("w-pla", ctx());
    const r = stepWordFlow(s, { type: "attempt", attempt: captured() }, T0, ctx());
    expect(r).toEqual({ state: s, effects: [], ignored: true });
    const done = run([{ type: "skip" }]).state;
    for (const e of ALL_EVENTS) expect(stepWordFlow(done, e, T0, ctx()).ignored).toBe(true);
  });

  it("a long random walk (seeded) only ever sits in phases that accept a way forward", () => {
    const rng = mulberry32(2026);
    const c = ctx();
    let state = startWordFlow("w-pla", c);
    const seen = new Set<FlowPhase>();
    for (let i = 0; i < 3000; i++) {
      seen.add(state.phase);
      if (state.phase === "done") {
        state = startWordFlow(rng() < 0.5 ? "w-pla" : "w-ma", c);
        continue;
      }
      // mostly real events, rarely skip, so long not-yet runs and step-backs happen
      const pool = ALL_EVENTS.filter((e) => e.type !== "skip" || rng() < 0.02);
      const pick = pool[Math.floor(rng() * pool.length)];
      const values: UtteranceValues = { ...GOOD, nasalance: Math.round(rng() * 80), loudEnough: rng() > 0.15, airflow: rng() < 0.3 ? undefined : rng() * 0.4 };
      const e: FlowEvent = pick.type === "attempt" ? { type: "attempt", attempt: captured(values, T0 + i) } : pick;
      state = stepWordFlow(state, e, T0 + i, c).state;
      if (state.phase !== "done") expect(ACCEPTED_EVENTS[state.phase].length).toBeGreaterThan(1);
    }
    expect([...seen].sort()).toEqual(["awaitRating", "celebrate", "childTurn", "done", "hint", "modelDemo", "modelReplay", "stepBack", "valuesOnlyAck"]);
  });
});

describe("attempt record (sent through the injected AttemptSink)", () => {
  it("carries every field the therapist needs", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured(GOOD, T0, { liveVisual: false }) }, { type: "rate", rating: "like" }]);
    expect(records(r)[0]).toEqual({
      id: `C-TEST-01|w-pla|${T0}|1`,
      childId: "C-TEST-01",
      deviceId: "DEV-MOCK-1",
      source: "mock",
      itemId: "w-pla",
      word: "ปลา",
      attemptNo: 1,
      seq: { first: 100, last: 132 },
      nasalance: 18,
      levels: { oralDb: -28, nasalDb: -42 },
      loudEnough: true,
      airflow: 0.05,
      threshold: { maxNasalance: 30, maxAirflow: 0.2 },
      rating: "like",
      heardAs: null,
      pass: { values: true, word: true, full: true, valuesOnly: false, clusterDropped: false, airflowChecked: true },
      outcome: "pass",
      reasons: [],
      cueShown: { liveVisual: false, hint: null },
      stepBack: false,
      streakAfter: 0,
      closedBy: "judged",
      exampleKind: "tts",
      startedAt: new Date(T0).toISOString(),
      endedAt: new Date(T0 + 800).toISOString(),
      ratedAt: new Date(T0 + 3000).toISOString(),
      audioRef: `clip-${T0}`,
    });
  });

  it("leaves airflow out when the device has no sensor, and allows no audio and no sequence numbers", () => {
    const noSensor: UtteranceValues = { nasalance: 18, levels: { oralDb: null, nasalDb: null }, loudEnough: true };
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured(noSensor, T0, { audioRef: null, seq: null }) }, { type: "rate", rating: "like" }]);
    const rec = records(r)[0];
    expect("airflow" in rec).toBe(false);
    expect(rec.pass.airflowChecked).toBe(false);
    expect(rec.audioRef).toBeNull();
    expect(rec.seq).toBeNull();
    expect(rec.outcome).toBe("pass");
  });

  it("snapshots the threshold, so a later change by the therapist does not rewrite history", () => {
    const item: LessonItemRef = { id: "x", word: "ปู", resonance: "oral", threshold: { maxNasalance: 30 } };
    const c = ctx({ item: (id) => (id === "x" ? item : undefined) });
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "like" }], c, startWordFlow("x", c));
    item.threshold.maxNasalance = 10;
    expect(records(r)[0].threshold.maxNasalance).toBe(30);
  });

  it("records no example kind when no voice registry is injected", () => {
    const c = ctx({ example: undefined });
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured() }, { type: "rate", rating: "like" }], c, startWordFlow("w-pla", c));
    expect(records(r)[0].exampleKind).toBeNull();
  });

  it("falls back to the event time when the capture's timestamps are broken", () => {
    const r = run([{ type: "demoDone" }, { type: "attempt", attempt: captured(GOOD, Number.NaN, { endedAt: Number.NaN }) }, { type: "rate", rating: "like" }]);
    expect(records(r)[0].startedAt).toBe(new Date(T0 + 2000).toISOString());
  });

  it("is deterministic: the same script gives the same records and alerts", () => {
    const script: FlowEvent[] = [{ type: "demoDone" }, ...notYetLoop(T0), ...notYetLoop(T0 + 1), { type: "attempt", attempt: captured(GOOD, T0 + 2) }, { type: "rate", rating: "notLike" }];
    expect(run(script).effects).toEqual(run(script).effects);
  });
});

describe("trailingNotPassed (streak carried into the next session)", () => {
  type R = Parameters<typeof trailingNotPassed>[0][number];
  const rec = (itemId: string, streakAfter: number, startedAt: string, attemptNo = 1, source: R["source"] = "device"): R => ({ itemId, streakAfter, startedAt, attemptNo, source });

  it("is the streak after the item's latest attempt, in time order, whatever order the records come in", () => {
    const list = [
      rec("w-pla", 2, "2026-12-21T09:00:05Z"),
      rec("w-pla", 0, "2026-12-20T09:00:00Z"),
      rec("w-pla", 1, "2026-12-21T09:00:01Z"),
      rec("s-pa", 1, "2026-12-22T09:00:06Z"),
    ];
    expect(trailingNotPassed(list, "w-pla")).toBe(2);
    expect(trailingNotPassed(list, "s-pa")).toBe(1);
    expect(trailingNotPassed(list, "w-ma")).toBe(0);
    expect(trailingNotPassed([rec("x", 1, "2026-12-21T09:00:00Z", 1), rec("x", 2, "2026-12-21T09:00:00Z", 2)], "x")).toBe(2);
  });

  it("starts again after a step-back: coming back to the word does not step back on the first miss", () => {
    const c = ctx();
    const first = run([{ type: "demoDone" }, ...notYetLoop(T0), ...notYetLoop(T0 + 1), { type: "attempt", attempt: captured(GOOD, T0 + 2) }, { type: "rate", rating: "notLike" }], c);
    expect(first.state.phase).toBe("stepBack");
    const carried = trailingNotPassed(records(first), "w-pla");
    expect(carried).toBe(0);
    const again = run([{ type: "demoDone" }, { type: "attempt", attempt: captured(GOOD, T0 + 9) }, { type: "rate", rating: "notLike" }], c, startWordFlow("w-pla", c, { initialStreak: carried }));
    expect(again.state.phase).toBe("hint");
    expect(alerts(again)).toEqual([]);
  });

  it("starts again after an alert with no easier item", () => {
    const c = ctx();
    const r = run([{ type: "demoDone" }, ...notYetLoop(T0), ...notYetLoop(T0 + 1), { type: "attempt", attempt: captured(GOOD, T0 + 2) }, { type: "rate", rating: "notLike" }], c, startWordFlow("s-pa", c));
    expect(alerts(r)).toHaveLength(1);
    expect(trailingNotPassed(records(r), "s-pa")).toBe(0);
  });

  it("keeps mock (demo) and device data apart when asked", () => {
    const list = [rec("w-pla", 2, "2026-12-21T09:00:00Z", 1, "device"), rec("w-pla", 0, "2026-12-21T10:00:00Z", 1, "mock")];
    expect(trailingNotPassed(list, "w-pla", "device")).toBe(2);
    expect(trailingNotPassed(list, "w-pla", "mock")).toBe(0);
  });
});

describe("createWordFlow driver", () => {
  it("stamps events with the injected clock and pushes records and alerts to the injected sinks", () => {
    const written: AttemptRecord[] = [];
    const raised: ClinicianAlert[] = [];
    let t = T0;
    const flow = createWordFlow("w-pla", {
      ...ctx(),
      now: () => (t += 500),
      sink: { write: (r) => void written.push(r) },
      alerts: { alert: (a) => void raised.push(a) },
    }, { initialStreak: 2 });
    flow.send({ type: "demoDone" });
    flow.send({ type: "attempt", attempt: captured() });
    const s = flow.send({ type: "rate", rating: "notLike" });
    expect(s.phase).toBe("stepBack");
    expect(flow.state).toBe(s);
    expect(written).toHaveLength(1);
    expect(written[0].ratedAt).toBe(new Date(T0 + 1500).toISOString());
    expect(raised).toEqual([expect.objectContaining({ itemId: "w-pla", toItemId: "s-pa", at: new Date(T0 + 1500).toISOString() })]);
  });

  it("keeps going when storage throws or rejects, and reports the error", async () => {
    const onSinkError = vi.fn();
    const flow = createWordFlow("w-pla", {
      ...ctx(),
      now: () => T0,
      sink: { write: () => Promise.reject(new Error("disk full")) },
      alerts: {
        alert: () => {
          throw new Error("offline");
        },
      },
      onSinkError,
    }, { initialStreak: 2 });
    flow.send({ type: "demoDone" });
    flow.send({ type: "attempt", attempt: captured() });
    expect(() => flow.send({ type: "rate", rating: "notLike" })).not.toThrow();
    expect(flow.state.phase).toBe("stepBack");
    await Promise.resolve();
    await Promise.resolve();
    expect(onSinkError).toHaveBeenCalledTimes(2);
    expect(flow.send({ type: "stepBackDone" }).phase).toBe("modelDemo");
  });
});
