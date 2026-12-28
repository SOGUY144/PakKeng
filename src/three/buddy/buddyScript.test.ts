import { describe, expect, it } from "vitest";
import type { ScriptFrame } from "./buddyDrive";
import { BUDDY_WORDS, sampleScript, scriptFor, wordInfo } from "./buddyScript";

const at = (word: string, t: number): ScriptFrame => sampleScript(scriptFor(word), t);

/** Scan the timeline every 10 ms. */
function scan(word: string) {
  const s = scriptFor(word);
  const frames: { t: number; f: ScriptFrame }[] = [];
  for (let t = 0; t <= s.duration + 1e-9; t += 0.01) frames.push({ t, f: sampleScript(s, t) });
  return { s, frames };
}

describe("buddyScript: ป/บ — lips closed → release burst → open vowel", () => {
  it("ปา: the lips close fully and the mouth stays shut before the release", () => {
    const { s } = scan("ปา");
    const hold = at("ปา", s.release - 0.08);
    expect(hold.lips).toBeGreaterThan(0.95);
    expect(hold.mouth).toBeLessThan(0.05);
    expect(hold.oral).toBe(0);
  });

  it("ปา: a burst of air at the release, then the mouth opens wide for า with mouth air and no nose sound", () => {
    const { s, frames } = scan("ปา");
    const peak = Math.max(...frames.map((x) => x.f.burst));
    expect(peak).toBeGreaterThan(0.9);
    const firstBurst = frames.find((x) => x.f.burst > 0.5);
    expect(firstBurst?.t).toBeGreaterThanOrEqual(s.release - 0.005);
    const vowel = at("ปา", s.release + 0.25);
    expect(vowel.mouth).toBeGreaterThan(0.8);
    expect(vowel.lips).toBe(0);
    expect(vowel.oral).toBeGreaterThan(0.7);
    expect(vowel.nasal).toBe(0);
    expect(vowel.burst).toBe(0);
  });

  it("ปู: same closure and burst, but a small rounded mouth for อู", () => {
    const { s } = scan("ปู");
    expect(at("ปู", s.release - 0.08).lips).toBeGreaterThan(0.95);
    const u = at("ปู", s.release + 0.25);
    expect(u.round).toBeGreaterThan(0.8);
    expect(u.mouth).toBeLessThan(at("ปา", scriptFor("ปา").release + 0.25).mouth);
  });

  it("ปลา is said like ปา (Thai drops the ล): the same lip timeline", () => {
    const a = scan("ปา").frames.map((x) => x.f.lips);
    const b = scan("ปลา").frames.map((x) => x.f.lips);
    expect(b).toEqual(a);
  });
});

describe("buddyScript: ม — lips closed while the sound goes through the nose (correct for ม)", () => {
  it("แมว: during the closure the nose sounds and there is no plosive burst", () => {
    const { s, frames } = scan("แมว");
    const hum = at("แมว", s.release - 0.08);
    expect(hum.lips).toBeGreaterThan(0.95);
    expect(hum.nasal).toBeGreaterThan(0.6);
    expect(hum.oral).toBe(0);
    expect(Math.max(...frames.map((x) => x.f.burst))).toBe(0);
    expect(at("แมว", s.release + 0.25).mouth).toBeGreaterThan(0.5);
  });
});

describe("buddyScript: shape of every timeline", () => {
  it("starts and ends at rest (mouth shut, lips relaxed, no air)", () => {
    for (const w of BUDDY_WORDS) {
      const s = scriptFor(w.word);
      for (const t of [0, s.duration, s.duration + 1]) {
        const f = sampleScript(s, t);
        expect([f.mouth, f.lips, f.oral, f.nasal, f.burst]).toEqual([0, 0, 0, 0, 0]);
      }
    }
  });

  it("all values stay within 0..1", () => {
    for (const w of BUDDY_WORDS) {
      for (const { f } of scan(w.word).frames) {
        for (const v of [f.mouth, f.lips, f.round, f.oral, f.nasal, f.burst]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("an unknown word still gets a gentle open–close syllable (never a crash)", () => {
    const s = scriptFor("ไม่มีในรายการ");
    expect(s.duration).toBeGreaterThan(0.5);
    expect(sampleScript(s, s.duration / 2).mouth).toBeGreaterThan(0.3);
  });

  it("each word in the lab list has a picture and a resonance label", () => {
    for (const w of BUDDY_WORDS) {
      expect(wordInfo(w.word)).toBe(w);
      expect(w.picture).toBeTruthy();
      expect(["oral", "nasal"]).toContain(w.resonance);
    }
  });

  it("sampling into a given frame reuses it", () => {
    const into: ScriptFrame = { mouth: 0, lips: 0, round: 0, oral: 0, nasal: 0, burst: 0 };
    expect(sampleScript(scriptFor("ปา"), 0.5, into)).toBe(into);
  });
});

describe("buddyScript: the sounds of the device check", () => {
  it("มมม: the lips stay shut for the whole hum, the sound goes through the nose, and no air leaves the mouth", () => {
    const { s, frames } = scan("มมม");
    expect(s.duration).toBeGreaterThan(1.8);
    for (const { t, f } of frames) {
      expect(f.mouth).toBe(0);
      expect(f.oral).toBe(0);
      expect(f.burst).toBe(0);
      if (t > 0.4 && t < s.duration - 0.4) {
        expect(f.lips).toBeGreaterThan(0.95);
        expect(f.nasal).toBeGreaterThan(0.6);
      }
    }
  });

  it("ปา ปา: two bursts, the lips shut before each, nothing through the nose", () => {
    const { frames } = scan("ปา ปา");
    const starts = frames.filter((x, i) => i > 0 && x.f.burst > 0.5 && frames[i - 1].f.burst <= 0.5).map((x) => x.t);
    expect(starts).toHaveLength(2);
    for (const t of starts) expect(at("ปา ปา", t - 0.05).lips).toBeGreaterThan(0.95);
    expect(Math.max(...frames.map((x) => x.f.nasal))).toBe(0);
    expect(frames[frames.length - 1].f.mouth).toBe(0);
  });

  it("they are not words of the lesson or the lab", () => {
    expect(BUDDY_WORDS.map((w) => w.word)).toEqual(["ปา", "ปู", "ปลา", "แมว"]);
  });
});
