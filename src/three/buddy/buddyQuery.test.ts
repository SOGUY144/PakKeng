import { describe, expect, it } from "vitest";
import { parseBuddyQuery } from "./buddyQuery";

describe("parseBuddyQuery: reproducible screenshots of #/buddy", () => {
  it("reads state, character, word, values, hint and hold time", () => {
    const q = parseBuddyQuery("#/buddy?state=tryAgain&who=dog&word=pu&loud=0.8&nasal=50&air=0.4&hint=nose&t=0.45");
    expect(q.controls).toEqual({ state: "tryAgain", who: "dog", word: "ปู", loud: 0.8, nasal: 50, air: 0.4, hint: "nose", hold: 0.45 });
    expect(q.force2d).toBe(false);
    expect(q.reduced).toBeNull();
  });

  it("modelSpeaking from the URL loops the example word so it can be watched", () => {
    expect(parseBuddyQuery("#/buddy?state=modelSpeaking").controls).toMatchObject({ state: "modelSpeaking", loopModel: true });
  });

  it("ignores unknown values and clamps numbers", () => {
    const q = parseBuddyQuery("#/buddy?state=nope&who=cat&word=zzz&loud=5&nasal=-3&air=x&hint=mouth");
    expect(q.controls).toEqual({ loud: 1, nasal: 0 });
  });

  it("2D picture, reduced motion, rhythm and device source switches", () => {
    const q = parseBuddyQuery("#/buddy?gfx=2d&reduced=1&rhythm=1&src=device");
    expect(q.force2d).toBe(true);
    expect(q.reduced).toBe(true);
    expect(q.controls).toEqual({ rhythm: true, source: "device" });
    expect(parseBuddyQuery("#/buddy").controls).toEqual({});
    expect(parseBuddyQuery("#/buddy?word=%E0%B9%81%E0%B8%A1%E0%B8%A7").controls.word).toBe("แมว");
  });
});
