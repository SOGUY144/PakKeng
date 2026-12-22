import { describe, expect, it } from "vitest";
import { LISTEN_ROUNDS, LISTEN_WORDS, ListenGame } from "./listen";

/** Deterministic "random" numbers. */
const rng = (seed = 1) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const other = (g: ListenGame) => g.view().choices.find((c) => c.id !== g.view().word.id)!;
const run = (g: ListenGame, ms: number) => {
  for (let t = 0; t < ms; t += 20) g.tick(20);
};

describe("ฟังแล้วแตะ: hear the word, tap its picture", () => {
  it("always shows the word heard among 3 different pictures, and never asks the same word twice in a row", () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = new ListenGame(rng(seed));
      let last = "";
      while (!g.view().done) {
        const v = g.view();
        expect(v.choices).toHaveLength(3);
        expect(new Set(v.choices.map((c) => c.id)).size).toBe(3);
        expect(v.choices).toContain(v.word);
        expect(v.word.id).not.toBe(last);
        last = v.word.id;
        g.tap(v.word.id);
        run(g, 3000);
      }
      expect(g.view().found).toBe(LISTEN_ROUNDS);
    }
  });

  it("the tapped picture that was heard is found; a moment later the next word comes", () => {
    const g = new ListenGame(rng());
    g.tap(g.view().word.id);
    expect(g.view()).toMatchObject({ phase: "found", found: 1, index: 0 });
    run(g, 3000);
    expect(g.view()).toMatchObject({ phase: "say", index: 1 });
  });

  it("another picture simply plays the word again; after two of them the right one is pointed out", () => {
    const g = new ListenGame(rng());
    const say = g.view().sayId;
    g.tap(other(g).id);
    expect(g.view()).toMatchObject({ phase: "say", again: true, help: false, found: 0 });
    expect(g.view().sayId).toBeGreaterThan(say);
    g.tap(other(g).id);
    expect(g.view().help).toBe(true);
    g.tap(g.view().word.id);
    run(g, 3000);
    expect(g.view()).toMatchObject({ again: false, help: false });
  });

  it("keeps no count of other taps: there is nothing to save about right or wrong", () => {
    const g = new ListenGame(rng());
    g.tap(other(g).id);
    expect(Object.keys(g.view()).sort()).toEqual(["again", "choices", "done", "found", "help", "index", "phase", "practiceMs", "sayId", "total", "word"]);
  });

  it("taps do nothing while a found picture is celebrated or after the end", () => {
    const g = new ListenGame(rng());
    g.tap(g.view().word.id);
    g.tap(g.view().word.id);
    g.tap(other(g).id);
    expect(g.view()).toMatchObject({ phase: "found", found: 1 });
  });

  it("a pause says the word again and adds no time", () => {
    const g = new ListenGame(rng());
    run(g, 1000);
    const say = g.view().sayId;
    g.spoken(say);
    expect(g.view().phase).toBe("pick");
    g.interrupt();
    expect(g.view()).toMatchObject({ phase: "say", practiceMs: 1000 });
    expect(g.view().sayId).toBeGreaterThan(say);
  });

  it("words that sound the same in everyday Thai are never offered together", () => {
    expect(LISTEN_WORDS.map((w) => w.word)).not.toContain("ปา");
  });
});
