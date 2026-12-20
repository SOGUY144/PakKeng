import { describe, expect, it } from "vitest";
import { audioAllowed, checkChildCode, validateRegistration, type RegistrationInput } from "./registration";
import { getDB, registerChild, updateRegistration } from "./store";

const NOW = new Date("2026-12-20T03:00:00.000Z");

const base: RegistrationInput = {
  code: "C-101",
  vp: { closure: "borderline", method: "nasoendoscopy", assessedOn: "2026-11-02" },
  fistula: "no",
  goals: ["ออกเสียง ป ต ก โดยลมไม่รั่วออกจมูก"],
  notes: "",
};

describe("child code — a code, never a name", () => {
  it.each(["C-014", "PK-2026-07", "c009", "A1"])("accepts %s", (code) => {
    expect(checkChildCode(code).error).toBeNull();
  });

  it.each([
    ["สมชาย ใจดี", "Thai first + last name"],
    ["ด.ช.สมชาย", "Thai honorific"],
    ["เด็กหญิงมะลิ", "Thai honorific, no space"],
    ["มะลิ", "a Thai nickname"],
    ["John Smith", "English first + last name"],
    ["Mr. Smith", "English honorific"],
    ["Somchai", "a single English name (no digit)"],
    ["1103700012345", "a Thai national ID number"],
    ["0812345678", "a phone number"],
    ["", "empty"],
    ["C 014", "a space"],
    ["C-0141234567890123", "too long"],
  ])("rejects %s (%s)", (code) => {
    expect(checkChildCode(code).error).not.toBeNull();
  });

  it("warns (but accepts) codes that may still identify the child", () => {
    expect(checkChildCode("123456").warnings.join(" ")).toMatch(/HN/);
    expect(checkChildCode("Somchai1").error).toBeNull();
    expect(checkChildCode("Somchai1").warnings.length).toBeGreaterThan(0);
  });

  it("rejects a code already in use, whatever the letter case", () => {
    expect(checkChildCode("c-014", ["C-014"]).error).toMatch(/มีรหัสนี้แล้ว/);
  });
});

describe("registration fields", () => {
  it("a complete registration is normalised (trimmed, goals de-duplicated, consent not asked yet)", () => {
    const r = validateRegistration({ ...base, code: " C-101 ", goals: [" ก ", "ก", "", "ข"] }, { now: NOW });
    expect(r.ok).toBe(true);
    expect(r.value).toMatchObject({
      code: "C-101",
      vp: { closure: "borderline", method: "nasoendoscopy", assessedOn: "2026-11-02" },
      fistula: "no",
      goals: ["ก", "ข"],
      consent: { audio: "not-asked", recordedAt: null },
      registeredAt: NOW.toISOString(),
    });
  });

  it("knows every assessment method and the unknowns", () => {
    for (const method of ["nasoendoscopy", "videofluoroscopy", "perceptual", "unknown"] as const) {
      expect(validateRegistration({ ...base, vp: { closure: method === "unknown" ? "unknown" : "complete", method } }, { now: NOW }).ok).toBe(true);
    }
    for (const fistula of ["yes", "no", "unknown"] as const) expect(validateRegistration({ ...base, fistula }, { now: NOW }).ok).toBe(true);
  });

  it("rejects values outside the lists and contradictions", () => {
    const bad = validateRegistration({ ...base, vp: { closure: "great", method: "mri" }, fistula: "maybe" } as unknown as RegistrationInput, { now: NOW });
    expect(bad.ok).toBe(false);
    expect(Object.keys(bad.errors).sort()).toEqual(["fistula", "vp"]);
    // a method without a result is contradictory
    expect(validateRegistration({ ...base, vp: { closure: "unknown", method: "videofluoroscopy" } }, { now: NOW }).errors.vp).toBeDefined();
    // a result without a method is allowed but flagged
    const noMethod = validateRegistration({ ...base, vp: { closure: "incomplete", method: "unknown" } }, { now: NOW });
    expect(noMethod.ok).toBe(true);
    expect(noMethod.warnings.join(" ")).toMatch(/วิธีประเมิน/);
  });

  it("an assessment date must be a real date that is not in the future", () => {
    expect(validateRegistration({ ...base, vp: { ...base.vp, assessedOn: "2026-02-30" } }, { now: NOW }).errors.vp).toBeDefined();
    expect(validateRegistration({ ...base, vp: { ...base.vp, assessedOn: "2027-01-01" } }, { now: NOW }).errors.vp).toBeDefined();
  });

  it("needs 1–5 training goals of at most 120 characters", () => {
    expect(validateRegistration({ ...base, goals: [] }, { now: NOW }).errors.goals).toBeDefined();
    expect(validateRegistration({ ...base, goals: ["1", "2", "3", "4", "5", "6"] }, { now: NOW }).errors.goals).toBeDefined();
    expect(validateRegistration({ ...base, goals: ["ก".repeat(121)] }, { now: NOW }).errors.goals).toBeDefined();
  });

  it("warns when the notes look like they hold a name, phone or ID number", () => {
    const r = validateRegistration({ ...base, notes: "แม่ชื่อนางสมศรี โทร 0812345678" }, { now: NOW });
    expect(r.ok).toBe(true);
    expect(r.warnings.join(" ")).toMatch(/ระบุตัวตน/);
    expect(validateRegistration({ ...base, notes: "ก".repeat(501) }, { now: NOW }).errors.notes).toBeDefined();
  });

  it("audio consent: 'granted' needs the date it was recorded; only 'granted' allows audio", () => {
    expect(validateRegistration({ ...base, consent: { audio: "granted", recordedAt: null } }, { now: NOW }).errors.consent).toBeDefined();
    const ok = validateRegistration({ ...base, consent: { audio: "granted", recordedAt: "2026-12-01" } }, { now: NOW });
    expect(ok.ok).toBe(true);
    expect(audioAllowed(ok.value)).toBe(true);
    expect(audioAllowed(validateRegistration(base, { now: NOW }).value)).toBe(false);
    expect(audioAllowed(undefined)).toBe(false);
  });
});

describe("registering a child in the store (no UI yet)", () => {
  it("adds a child with the code as id, a placeholder nickname and the default plan; keeps the registration", () => {
    const before = getDB().children.length;
    const r = registerChild({ ...base, code: "PK-777" });
    expect(r.ok).toBe(true);
    const c = getDB().children.find((x) => x.id === "PK-777")!;
    expect(getDB().children).toHaveLength(before + 1);
    expect(c.nickname).toBe("[ชื่อเล่น]");
    expect(c.sampleStars).toBe(0);
    expect(c.registration?.vp.method).toBe("nasoendoscopy");
  });

  it("refuses a name-like or duplicate code and changes nothing", () => {
    const before = getDB().children.length;
    expect(registerChild({ ...base, code: "สมชาย ใจดี" }).ok).toBe(false);
    expect(registerChild({ ...base, code: "C-014" }).errors.code).toMatch(/มีรหัสนี้แล้ว/);
    expect(getDB().children).toHaveLength(before);
  });

  it("updates a registration (the seeded sample children start unregistered) but never changes the code", () => {
    expect(getDB().children.find((c) => c.id === "C-021")?.registration).toBeUndefined();
    const r = updateRegistration("C-021", { ...base, code: "C-021", fistula: "yes" });
    expect(r.ok).toBe(true);
    expect(getDB().children.find((c) => c.id === "C-021")?.registration?.fistula).toBe("yes");
    expect(updateRegistration("C-021", { ...base, code: "C-999" }).errors.code).toBeDefined();
    expect(updateRegistration("NOPE-1", { ...base, code: "NOPE-1" }).ok).toBe(false);
  });
});
