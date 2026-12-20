/**
 * Level gating (brief 4.5): a new level opens for home practice only after the therapist has listened to the child's
 * first recordings of it and approved.
 *
 *   locked ──openForClinic──▶ clinicOnly ──submitForReview──▶ awaitingReview ──approveHome──▶ approvedHome
 *                                 ▲                               │  (markListened ×N)               │
 *                                 └──────── requestMoreClinic ────┘                                  │
 *                                 └──────────────────────── revokeHome ──────────────────────────────┘
 *   any open state ──lock──▶ locked
 *
 * Pure reducer: no clock (actions carry `at`), no storage (#8 stores the LevelGate object), never throws.
 * A refused action returns the same gate object and a reason code. There is no login yet, so `by` is only recorded,
 * not verified — the dashboard must restrict these actions to the therapist once accounts exist.
 */

export type LevelStatus = "locked" | "clinicOnly" | "awaitingReview" | "approvedHome";

export interface GateRules {
  /** First recordings the therapist must receive (and listen to) before approving home practice. */
  minReviewClips: number;
}

/** Prototype default; the therapist decides the real number. */
export const DEFAULT_GATE_RULES: GateRules = { minReviewClips: 3 };

export type GateAction =
  | { type: "openForClinic"; by: string; at: string }
  /** The first recordings of this level (clip ids, or ids of live clinic attempts the therapist heard in person). */
  | { type: "submitForReview"; clipIds: readonly string[]; at: string; by?: string }
  | { type: "markListened"; clipId: string; by: string; at: string }
  | { type: "approveHome"; by: string; at: string }
  | { type: "requestMoreClinic"; by: string; at: string; note?: string }
  | { type: "revokeHome"; by: string; at: string; reason: string }
  | { type: "lock"; by: string; at: string; reason?: string };

export interface GateHistoryEntry {
  action: GateAction["type"];
  from: LevelStatus;
  to: LevelStatus;
  by: string | null;
  at: string;
  note?: string;
}

export interface LevelGate {
  childId: string;
  levelId: string;
  status: LevelStatus;
  /** First recordings sent for the therapist's review. */
  reviewClipIds: string[];
  /** The ones the therapist has listened to. */
  listenedClipIds: string[];
  approvedBy: string | null;
  approvedAt: string | null;
  history: GateHistoryEntry[];
}

export type GateRejection = "wrongStatus" | "tooFewClips" | "unknownClip" | "notAllListened" | "reasonRequired" | "therapistRequired";

export interface GateResult {
  gate: LevelGate;
  /** null = accepted. */
  rejected: GateRejection | null;
}

export function newLevelGate(childId: string, levelId: string): LevelGate {
  return { childId, levelId, status: "locked", reviewClipIds: [], listenedClipIds: [], approvedBy: null, approvedAt: null, history: [] };
}

export const canPractiseAtHome = (g: Pick<LevelGate, "status">): boolean => g.status === "approvedHome";
export const canPractiseInClinic = (g: Pick<LevelGate, "status">): boolean => g.status !== "locked";

/** Level ids this child may practise at home. */
export function homeLevelIds(gates: readonly LevelGate[], childId: string): Set<string> {
  return new Set(gates.filter((g) => g.childId === childId && canPractiseAtHome(g)).map((g) => g.levelId));
}

/** Fresh empty lists every time, so two gates never share an array. */
const cleared = (): Partial<LevelGate> => ({ reviewClipIds: [], listenedClipIds: [], approvedBy: null, approvedAt: null });

export function reduceLevelGate(gate: LevelGate, action: GateAction, rules: GateRules = DEFAULT_GATE_RULES): GateResult {
  const refuse = (rejected: GateRejection): GateResult => ({ gate, rejected });
  const accept = (to: LevelStatus, patch: Partial<LevelGate>, note?: string): GateResult => {
    const entry: GateHistoryEntry = { action: action.type, from: gate.status, to, by: action.by ?? null, at: action.at };
    if (note) entry.note = note;
    return { gate: { ...gate, ...patch, status: to, history: [...gate.history, entry] }, rejected: null };
  };
  // Everything but the device/app submitting clips is a therapist decision and must say who made it.
  // (typeof check: gates and actions may come back from storage without the field)
  if (action.type !== "submitForReview" && (typeof action.by !== "string" || !action.by.trim())) return refuse("therapistRequired");

  switch (action.type) {
    case "openForClinic":
      return gate.status === "locked" ? accept("clinicOnly", {}) : refuse("wrongStatus");

    case "submitForReview": {
      if (gate.status !== "clinicOnly") return refuse("wrongStatus");
      const ids = [...new Set(action.clipIds.filter((c) => c.trim().length > 0))];
      if (ids.length < Math.max(1, rules.minReviewClips)) return refuse("tooFewClips");
      return accept("awaitingReview", { reviewClipIds: ids, listenedClipIds: [] });
    }

    case "markListened": {
      if (gate.status !== "awaitingReview") return refuse("wrongStatus");
      if (!gate.reviewClipIds.includes(action.clipId)) return refuse("unknownClip");
      const listened = gate.listenedClipIds.includes(action.clipId) ? gate.listenedClipIds : [...gate.listenedClipIds, action.clipId];
      return accept("awaitingReview", { listenedClipIds: listened }, action.clipId);
    }

    case "approveHome": {
      if (gate.status !== "awaitingReview") return refuse("wrongStatus");
      const all = gate.reviewClipIds.length > 0 && gate.reviewClipIds.every((c) => gate.listenedClipIds.includes(c));
      if (!all) return refuse("notAllListened");
      return accept("approvedHome", { approvedBy: action.by, approvedAt: action.at });
    }

    case "requestMoreClinic":
      return gate.status === "awaitingReview" ? accept("clinicOnly", cleared(), action.note) : refuse("wrongStatus");

    case "revokeHome":
      if (gate.status !== "approvedHome") return refuse("wrongStatus");
      if (!action.reason.trim()) return refuse("reasonRequired");
      return accept("clinicOnly", cleared(), action.reason);

    case "lock":
      return gate.status === "locked" ? refuse("wrongStatus") : accept("locked", cleared(), action.reason);
  }
}
