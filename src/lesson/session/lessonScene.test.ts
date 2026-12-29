import { describe, expect, it } from "vitest";
import { HINT_COPY } from "../flow/copy";
import type { HintReason } from "../flow/types";
import { lessonScene, type LessonSceneInput } from "./lessonScene";

const view = (over: Partial<LessonSceneInput> = {}): LessonSceneInput => ({ stage: "playing", phase: "childTurn", word: "ปู", resonance: "oral", speaking: false, hint: null, stepBackWord: null, ...over });

describe("lessonScene", () => {
  it("shows a yellow ring and the mic only while the child's turn is open", () => {
    for (const phase of ["childTurn", "awaitRating"] as const) expect(lessonScene(view({ phase }))).toMatchObject({ tone: "listen", badge: "mic" });
    for (const phase of ["modelDemo", "modelReplay", "celebrate", "valuesOnlyAck", "hint", "stepBack", "done"] as const) {
      const s = lessonScene(view({ phase }));
      expect(s.tone).toBe("calm");
      expect(s.badge).not.toBe("mic");
    }
  });

  it("follows the word: air by the mouth, or by the nose when the word has a nasal sound", () => {
    expect(lessonScene(view())).toMatchObject({ picture: "papa", hint: "ให้ลมออกทางปาก" });
    expect(lessonScene(view({ word: "แมว", resonance: "nasal" }))).toMatchObject({ picture: "hum", hint: "คำนี้มีลมออกทางจมูก" });
  });

  it("never tells a nasal word to keep the air in the mouth", () => {
    for (const phase of ["modelDemo", "childTurn", "awaitRating", "hint", "valuesOnlyAck"] as const) {
      expect(lessonScene(view({ phase, word: "แมว", resonance: "nasal" })).hint ?? "").not.toContain("ปาก");
    }
  });

  it("says when it is listening", () => {
    expect(lessonScene(view({ speaking: true })).label).toBe("กำลังฟัง…");
    expect(lessonScene(view())).toMatchObject({ label: "ตาหนูพูดนะ", say: "พูดว่า “ปู”" });
  });

  it("smiles only for a pass; values without an adult's answer get a thank-you", () => {
    expect(lessonScene(view({ phase: "celebrate" })).picture).toBe("smile");
    expect(lessonScene(view({ phase: "valuesOnlyAck" })).picture).not.toBe("smile");
  });

  it("shows the easier word when it steps back", () => {
    expect(lessonScene(view({ phase: "stepBack", word: "ปลา", stepBackWord: "ปา" })).word).toBe("ปา");
    expect(lessonScene(view({ phase: "stepBack", word: "ปลา" })).word).toBe("ปลา");
  });

  it("hints with the agreed gentle lines and never says ผิด or พลาด", () => {
    for (const primary of Object.keys(HINT_COPY) as HintReason[]) {
      const s = lessonScene(view({ phase: "hint", hint: { primary, reasons: [primary] } }));
      expect(s.say).toBe(HINT_COPY[primary]);
      expect(`${s.label}${s.say}${s.hint}`).not.toMatch(/ผิด|พลาด/);
    }
  });

  it("the picture's label tells what to do, never what was measured", () => {
    for (const phase of ["modelDemo", "childTurn", "awaitRating", "hint"] as const) expect(lessonScene(view({ phase })).hint).not.toMatch(/%|กำลังออก|วัด/);
  });
});
