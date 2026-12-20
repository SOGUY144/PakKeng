/**
 * Example voice registry (brief 4.5): which recording the character plays as the model for a word, per child.
 *
 *   1. childClinic   — the therapist's recording of THIS child's best production, made at the clinic
 *   2. approvedHuman — a human voice the therapist approved for this word
 *   3. tts           — the device's Thai speech synthesis, always flagged "เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน"
 *
 * Swappable by data only: the registry is built from a list of entries (e.g. a JSON file read through
 * parseVoiceEntries); adding, retiring (active: false) or re-approving an entry changes the choice with no code change.
 * Consent rule: entries spoken by a child are ignored until `childVoicesAllowed` is turned on (Palm, after parental
 * consent). Until then an adult on the team may record in a child's slot (speaker: "adult").
 * No recording UI and no audio handling here; audioRef is opaque (a private storage key or a URL).
 */
import { AI_VOICE_WARNING } from "./copy";
import { normalizeThai } from "./targets";
import type { ExampleChoice } from "./types";

export interface VoiceEntry {
  id: string;
  /** The word exactly as written in the lesson (the full form: ปลา, not ปา). */
  word: string;
  kind: "childClinic" | "approvedHuman";
  /** Required for childClinic: whose recording it is. Ignored for approvedHuman. */
  childId?: string;
  speaker: "adult" | "child";
  audioRef: string;
  /** Therapist who recorded or approved it. Entries without it are never used. */
  approvedBy?: string;
  /** ISO time; the newest usable entry of a kind wins. */
  recordedAt: string;
  /** false = retired. Absent = active. */
  active?: boolean;
}

export interface VoiceRegistryOptions {
  /** Allow recordings spoken by children (only after parental consent). Default false. */
  childVoicesAllowed?: boolean;
}

export interface ExampleVoiceRegistry {
  choose(word: string, childId: string): ExampleChoice;
}

export interface InMemoryVoiceRegistry extends ExampleVoiceRegistry {
  readonly entries: readonly VoiceEntry[];
  /** Same options, new data. */
  withEntries(entries: readonly VoiceEntry[]): InMemoryVoiceRegistry;
}

const RANK: Record<VoiceEntry["kind"], number> = { childClinic: 0, approvedHuman: 1 };

/** Unparseable dates count as the oldest, so the id still decides between them. */
const recordedMs = (e: VoiceEntry): number => {
  const t = Date.parse(e.recordedAt);
  return Number.isFinite(t) ? t : 0;
};

/** Best first: kind rank, then newest, then id (so the order of the data never matters). */
function better(a: VoiceEntry, b: VoiceEntry): number {
  if (RANK[a.kind] !== RANK[b.kind]) return RANK[a.kind] - RANK[b.kind];
  const ta = recordedMs(a);
  const tb = recordedMs(b);
  if (ta !== tb) return tb - ta;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function createInMemoryVoiceRegistry(entries: readonly VoiceEntry[], opts: VoiceRegistryOptions = {}): InMemoryVoiceRegistry {
  const list = entries.map((e) => ({ ...e }));
  const usable = (e: VoiceEntry, word: string, childId: string): boolean => {
    if (e.active === false) return false;
    if (!e.approvedBy || !e.approvedBy.trim()) return false;
    if (!e.audioRef) return false;
    if (e.speaker === "child" && !opts.childVoicesAllowed) return false;
    if (normalizeThai(e.word) !== word) return false;
    if (e.kind === "childClinic" && e.childId !== childId) return false;
    return true;
  };
  return {
    entries: list,
    withEntries: (next) => createInMemoryVoiceRegistry(next, opts),
    choose(word, childId) {
      const w = normalizeThai(word);
      const best = list.filter((e) => usable(e, w, childId)).sort(better)[0];
      if (!best) return { kind: "tts", word: w, audioRef: null, entryId: null, aiWarning: AI_VOICE_WARNING };
      return { kind: best.kind, word: w, audioRef: best.audioRef, entryId: best.id, aiWarning: null };
    },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** Validate registry data loaded from JSON. Bad entries are reported, never thrown. */
export function parseVoiceEntries(raw: unknown): { entries: VoiceEntry[]; rejected: { index: number; reason: string }[] } {
  if (!Array.isArray(raw)) return { entries: [], rejected: [{ index: -1, reason: "not a list" }] };
  const entries: VoiceEntry[] = [];
  const rejected: { index: number; reason: string }[] = [];
  const seen = new Set<string>();
  raw.forEach((v: unknown, index) => {
    const reason = (() => {
      if (!isObj(v)) return "not an object";
      if (!nonEmpty(v.id)) return "id missing";
      if (seen.has(v.id)) return `duplicate id ${v.id}`;
      if (!nonEmpty(v.word)) return "word missing";
      if (v.kind !== "childClinic" && v.kind !== "approvedHuman") return "kind must be childClinic or approvedHuman";
      if (v.kind === "childClinic" && !nonEmpty(v.childId)) return "childClinic needs childId";
      if (v.speaker !== "adult" && v.speaker !== "child") return "speaker must be adult or child";
      if (!nonEmpty(v.audioRef)) return "audioRef missing";
      if (typeof v.recordedAt !== "string" || !Number.isFinite(Date.parse(v.recordedAt))) return "recordedAt must be an ISO time";
      if (v.approvedBy !== undefined && typeof v.approvedBy !== "string") return "approvedBy must be text";
      if (v.active !== undefined && typeof v.active !== "boolean") return "active must be true/false";
      return null;
    })();
    if (reason || !isObj(v)) {
      rejected.push({ index, reason: reason ?? "not an object" });
      return;
    }
    seen.add(v.id as string);
    const e: VoiceEntry = {
      id: v.id as string,
      word: v.word as string,
      kind: v.kind as VoiceEntry["kind"],
      speaker: v.speaker as VoiceEntry["speaker"],
      audioRef: v.audioRef as string,
      recordedAt: v.recordedAt as string,
    };
    if (typeof v.childId === "string") e.childId = v.childId;
    if (typeof v.approvedBy === "string") e.approvedBy = v.approvedBy;
    if (typeof v.active === "boolean") e.active = v.active;
    entries.push(e);
  });
  return { entries, rejected };
}
