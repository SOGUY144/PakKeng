import { describe, expect, it } from "vitest";
import { AI_VOICE_WARNING } from "./copy";
import { createInMemoryVoiceRegistry, parseVoiceEntries, type VoiceEntry } from "./voices";

// Placeholder refs only — no real audio, no real child.
const childStandIn: VoiceEntry = {
  id: "v-child-pla",
  word: "ปลา",
  kind: "childClinic",
  childId: "C-TEST-01",
  speaker: "adult", // an adult on the team records in the child's slot until consent exists
  audioRef: "private://clinic/C-TEST-01/pla-1.m4a",
  approvedBy: "ST-01",
  recordedAt: "2026-12-01T09:00:00.000Z",
};
const human: VoiceEntry = {
  id: "v-human-pla",
  word: "ปลา",
  kind: "approvedHuman",
  speaker: "adult",
  audioRef: "audio/examples/pla-adult.m4a",
  approvedBy: "ST-01",
  recordedAt: "2026-11-01T09:00:00.000Z",
};

describe("example voice registry: this child's clinic recording > approved human voice > AI/TTS (flagged)", () => {
  it("prefers the therapist's recording for this child", () => {
    const reg = createInMemoryVoiceRegistry([human, childStandIn]);
    expect(reg.choose("ปลา", "C-TEST-01")).toEqual({
      kind: "childClinic",
      word: "ปลา",
      audioRef: "private://clinic/C-TEST-01/pla-1.m4a",
      entryId: "v-child-pla",
      aiWarning: null,
    });
  });

  it("uses the approved human voice for another child (a child's recording is only for that child)", () => {
    const reg = createInMemoryVoiceRegistry([human, childStandIn]);
    expect(reg.choose("ปลา", "C-TEST-02")).toMatchObject({ kind: "approvedHuman", entryId: "v-human-pla", aiWarning: null });
  });

  it("falls back to TTS flagged with the AI warning when no human voice exists", () => {
    const reg = createInMemoryVoiceRegistry([human]);
    expect(reg.choose("ปู", "C-TEST-01")).toEqual({ kind: "tts", word: "ปู", audioRef: null, entryId: null, aiWarning: AI_VOICE_WARNING });
    expect(AI_VOICE_WARNING).toBe("เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน");
  });

  it("is swappable by data only: adding or retiring an entry changes the choice, no code change", () => {
    let reg = createInMemoryVoiceRegistry([]);
    expect(reg.choose("ปลา", "C-TEST-01").kind).toBe("tts");
    reg = reg.withEntries([human]);
    expect(reg.choose("ปลา", "C-TEST-01").kind).toBe("approvedHuman");
    reg = reg.withEntries([{ ...human, active: false }]);
    expect(reg.choose("ปลา", "C-TEST-01").kind).toBe("tts");
  });

  it("never uses an entry nobody approved", () => {
    const reg = createInMemoryVoiceRegistry([{ ...human, approvedBy: "" }, { ...childStandIn, approvedBy: undefined }]);
    expect(reg.choose("ปลา", "C-TEST-01").kind).toBe("tts");
  });

  it("does not use child voices until Palm enables them (consent first): adult voices only for now", () => {
    const realChild: VoiceEntry = { ...childStandIn, id: "v-real-child", speaker: "child" };
    expect(createInMemoryVoiceRegistry([realChild, human]).choose("ปลา", "C-TEST-01").kind).toBe("approvedHuman");
    expect(createInMemoryVoiceRegistry([realChild, human], { childVoicesAllowed: true }).choose("ปลา", "C-TEST-01").entryId).toBe("v-real-child");
  });

  it("matches the exact written word (the example is the full form: ปา's recording is not ปลา's model)", () => {
    const pa: VoiceEntry = { ...human, id: "v-pa", word: "ปา" };
    const reg = createInMemoryVoiceRegistry([pa]);
    expect(reg.choose("ปลา", "C-TEST-01").kind).toBe("tts");
    expect(reg.choose(" ปา ", "C-TEST-01").entryId).toBe("v-pa");
  });

  it("picks the newest recording of a kind, deterministically, whatever the entry order", () => {
    const newer: VoiceEntry = { ...human, id: "v-human-pla-2", recordedAt: "2026-12-10T09:00:00.000Z" };
    const sameTime: VoiceEntry = { ...human, id: "v-human-pla-0", recordedAt: newer.recordedAt };
    for (const order of [[human, newer, sameTime], [sameTime, newer, human]]) {
      expect(createInMemoryVoiceRegistry(order).choose("ปลา", "C-TEST-02").entryId).toBe("v-human-pla-0");
    }
  });

  it("still decides by id when dates cannot be read", () => {
    const a: VoiceEntry = { ...human, id: "v-a", recordedAt: "not a date" };
    const b: VoiceEntry = { ...human, id: "v-b", recordedAt: "" };
    expect(createInMemoryVoiceRegistry([a, b]).choose("ปลา", "C-TEST-02").entryId).toBe("v-a");
    expect(createInMemoryVoiceRegistry([b, a]).choose("ปลา", "C-TEST-02").entryId).toBe("v-a");
    // a readable date beats an unreadable one (treated as the oldest), in either order
    const dated: VoiceEntry = { ...human, id: "v-z", recordedAt: "2026-01-01T00:00:00.000Z" };
    expect(createInMemoryVoiceRegistry([a, dated]).choose("ปลา", "C-TEST-02").entryId).toBe("v-z");
    expect(createInMemoryVoiceRegistry([dated, a]).choose("ปลา", "C-TEST-02").entryId).toBe("v-z");
  });
});

describe("parseVoiceEntries (loading the registry from a JSON file)", () => {
  it("keeps valid entries and reports the rejected ones by index", () => {
    const raw = [
      human,
      { ...human, id: "" },
      { ...human, id: "x1", kind: "robot" },
      { ...childStandIn, id: "x2", childId: undefined },
      { ...human, id: "x3", audioRef: 42 },
      { ...human, id: "x4", speaker: "teen" },
      "nonsense",
      { ...human, id: "v-dup" },
      { ...human, id: "v-dup" },
    ];
    const { entries, rejected } = parseVoiceEntries(raw);
    expect(entries.map((e) => e.id)).toEqual(["v-human-pla", "v-dup"]);
    expect(rejected.map((r) => r.index)).toEqual([1, 2, 3, 4, 5, 6, 8]);
    expect(rejected.find((r) => r.index === 3)?.reason).toMatch(/childId/);
    expect(rejected.find((r) => r.index === 8)?.reason).toMatch(/duplicate/);
  });

  it("rejects input that is not a list", () => {
    expect(parseVoiceEntries({ nope: true })).toEqual({ entries: [], rejected: [{ index: -1, reason: "not a list" }] });
  });
});
