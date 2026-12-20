import { describe, expect, it } from "vitest";
import {
  DEFAULT_GATE_RULES,
  canPractiseAtHome,
  canPractiseInClinic,
  homeLevelIds,
  newLevelGate,
  reduceLevelGate,
  type GateAction,
  type LevelGate,
} from "./levelGate";

const T = (min: number) => new Date(Date.UTC(2026, 11, 21, 9, min)).toISOString();
const ST = "ST-01"; // therapist id (placeholder)

/** Apply actions in order; every one must be accepted. */
function apply(gate: LevelGate, actions: GateAction[]): LevelGate {
  return actions.reduce((g, a) => {
    const r = reduceLevelGate(g, a);
    expect(r.rejected, `${a.type} should be accepted`).toBeNull();
    return r.gate;
  }, gate);
}

const CLIPS = ["clip-1", "clip-2", "clip-3"];
const toReview = (): GateAction[] => [
  { type: "openForClinic", by: ST, at: T(0) },
  { type: "submitForReview", clipIds: CLIPS, at: T(1) },
];
const listenAll = (): GateAction[] => CLIPS.map((clipId, i) => ({ type: "markListened", clipId, by: ST, at: T(2 + i) }));

describe("level gate: locked → clinicOnly → awaitingReview → approvedHome (and revoke)", () => {
  it("starts locked: no clinic practice, no home practice", () => {
    const g = newLevelGate("C-TEST-01", "L1");
    expect(g.status).toBe("locked");
    expect(canPractiseInClinic(g)).toBe(false);
    expect(canPractiseAtHome(g)).toBe(false);
  });

  it("opens for home practice only after the therapist listened to the first recordings and approved", () => {
    let g = apply(newLevelGate("C-TEST-01", "L1"), toReview());
    expect(g.status).toBe("awaitingReview");
    expect(canPractiseInClinic(g)).toBe(true);
    expect(canPractiseAtHome(g)).toBe(false);

    // approving before listening is refused
    const early = reduceLevelGate(g, { type: "approveHome", by: ST, at: T(2) });
    expect(early).toEqual({ gate: g, rejected: "notAllListened" });

    g = apply(g, listenAll());
    expect(g.listenedClipIds).toEqual(CLIPS);
    g = apply(g, [{ type: "approveHome", by: ST, at: T(9) }]);
    expect(g.status).toBe("approvedHome");
    expect(canPractiseAtHome(g)).toBe(true);
    expect(g.approvedBy).toBe(ST);
    expect(g.approvedAt).toBe(T(9));
  });

  it("needs at least the minimum number of first recordings before review (prototype default 3)", () => {
    expect(DEFAULT_GATE_RULES.minReviewClips).toBe(3);
    const g = apply(newLevelGate("C-TEST-01", "L1"), [{ type: "openForClinic", by: ST, at: T(0) }]);
    expect(reduceLevelGate(g, { type: "submitForReview", clipIds: ["a", "b", "b"], at: T(1) }).rejected).toBe("tooFewClips");
    expect(reduceLevelGate(g, { type: "submitForReview", clipIds: ["a"], at: T(1) }, { minReviewClips: 1 }).rejected).toBeNull();
  });

  it("only clips that were sent for review can be marked as listened; marking twice is harmless", () => {
    let g = apply(newLevelGate("C-TEST-01", "L1"), toReview());
    expect(reduceLevelGate(g, { type: "markListened", clipId: "other", by: ST, at: T(2) }).rejected).toBe("unknownClip");
    g = apply(g, [{ type: "markListened", clipId: "clip-1", by: ST, at: T(2) }, { type: "markListened", clipId: "clip-1", by: ST, at: T(3) }]);
    expect(g.listenedClipIds).toEqual(["clip-1"]);
  });

  it("the therapist can ask for more clinic practice instead of approving", () => {
    let g = apply(newLevelGate("C-TEST-01", "L1"), [...toReview(), ...listenAll()]);
    g = apply(g, [{ type: "requestMoreClinic", by: ST, at: T(9), note: "ยังใช้เสียงจากคอแทน ก" }]);
    expect(g.status).toBe("clinicOnly");
    expect(g.reviewClipIds).toEqual([]);
    expect(g.listenedClipIds).toEqual([]);
    expect(canPractiseAtHome(g)).toBe(false);
  });

  it("revoking home approval sends the level back to clinic only and needs a new review to reopen", () => {
    let g = apply(newLevelGate("C-TEST-01", "L1"), [...toReview(), ...listenAll(), { type: "approveHome", by: ST, at: T(9) }]);
    expect(reduceLevelGate(g, { type: "revokeHome", by: ST, at: T(10), reason: " " }).rejected).toBe("reasonRequired");
    g = apply(g, [{ type: "revokeHome", by: ST, at: T(10), reason: "ถอยด่านบ่อย" }]);
    expect(g).toMatchObject({ status: "clinicOnly", approvedBy: null, approvedAt: null, reviewClipIds: [], listenedClipIds: [] });
    expect(canPractiseAtHome(g)).toBe(false);
    expect(reduceLevelGate(g, { type: "approveHome", by: ST, at: T(11) }).rejected).toBe("wrongStatus");
  });

  it("lock closes the level from any open state", () => {
    for (const steps of [toReview().slice(0, 1), toReview(), [...toReview(), ...listenAll(), { type: "approveHome", by: ST, at: T(9) } as GateAction]]) {
      const g = apply(apply(newLevelGate("C-TEST-01", "L1"), steps), [{ type: "lock", by: ST, at: T(20) }]);
      expect(g.status).toBe("locked");
      expect(canPractiseInClinic(g)).toBe(false);
    }
    expect(reduceLevelGate(newLevelGate("C-TEST-01", "L1"), { type: "lock", by: ST, at: T(0) }).rejected).toBe("wrongStatus");
  });

  it("refuses actions in the wrong state and therapist actions without a therapist id, without throwing or changing anything", () => {
    const g = newLevelGate("C-TEST-01", "L1");
    expect(reduceLevelGate(g, { type: "approveHome", by: ST, at: T(0) })).toEqual({ gate: g, rejected: "wrongStatus" });
    expect(reduceLevelGate(g, { type: "submitForReview", clipIds: CLIPS, at: T(0) }).rejected).toBe("wrongStatus");
    expect(reduceLevelGate(g, { type: "revokeHome", by: ST, at: T(0), reason: "x" }).rejected).toBe("wrongStatus");
    expect(reduceLevelGate(g, { type: "openForClinic", by: "", at: T(0) }).rejected).toBe("therapistRequired");
    const open = apply(g, [{ type: "openForClinic", by: ST, at: T(0) }]);
    expect(reduceLevelGate(open, { type: "openForClinic", by: ST, at: T(1) }).rejected).toBe("wrongStatus");
    // an action read back from storage without its therapist id is refused, not thrown
    const noBy = { type: "openForClinic", at: T(0) } as unknown as GateAction;
    expect(() => reduceLevelGate(g, noBy)).not.toThrow();
    expect(reduceLevelGate(g, noBy).rejected).toBe("therapistRequired");
  });

  it("never shares the emptied lists between gates", () => {
    const a = apply(newLevelGate("C-TEST-01", "L1"), [...toReview(), { type: "requestMoreClinic", by: ST, at: T(5) }]);
    const b = apply(newLevelGate("C-TEST-01", "L2"), [...toReview(), { type: "requestMoreClinic", by: ST, at: T(5) }]);
    expect(a.reviewClipIds).not.toBe(b.reviewClipIds);
    expect(a.listenedClipIds).not.toBe(b.listenedClipIds);
  });

  it("keeps an audit history of every accepted change and never mutates the input", () => {
    const g0 = newLevelGate("C-TEST-01", "L1");
    const snapshot = structuredClone(g0);
    const g = apply(g0, [...toReview(), ...listenAll(), { type: "approveHome", by: ST, at: T(9) }]);
    expect(g0).toEqual(snapshot);
    expect(g.history.map((h) => [h.action, h.from, h.to])).toEqual([
      ["openForClinic", "locked", "clinicOnly"],
      ["submitForReview", "clinicOnly", "awaitingReview"],
      ["markListened", "awaitingReview", "awaitingReview"],
      ["markListened", "awaitingReview", "awaitingReview"],
      ["markListened", "awaitingReview", "awaitingReview"],
      ["approveHome", "awaitingReview", "approvedHome"],
    ]);
    expect(g.history[5]).toMatchObject({ by: ST, at: T(9) });
  });
});

describe("homeLevelIds", () => {
  it("lists only this child's levels approved for home", () => {
    const approved = apply(newLevelGate("C-TEST-01", "L1"), [...toReview(), ...listenAll(), { type: "approveHome", by: ST, at: T(9) }]);
    const review = apply(newLevelGate("C-TEST-01", "L2"), toReview());
    const other = apply(newLevelGate("C-TEST-02", "L3"), [...toReview(), ...listenAll(), { type: "approveHome", by: ST, at: T(9) }]);
    expect([...homeLevelIds([approved, review, other], "C-TEST-01")]).toEqual(["L1"]);
  });
});
