import { describe, expect, it } from "vitest";
import { ISLAND_GAMES, islandPicture, wordSize, type IslandSpot } from "./homeIsland";
import type { AvatarSpecies } from "./schema";

const ALL = ["balloon", "bakery", "frog", "gate", "kick", "plane", "runner", "tower", "train"];
const SPECIES: AvatarSpecies[] = ["bunny", "puppy", "dino", "kitty"];

describe("Home's island", () => {
  it("has every game once", () => {
    expect(ISLAND_GAMES.map((g) => g.id).sort()).toEqual([...ALL].sort());
  });

  it.each(["wide", "tall"] as const)("%s: every game and name is on the picture, and no two tap areas overlap", (side) => {
    const spots: IslandSpot[] = ISLAND_GAMES.map((g) => g[side]);
    for (const s of spots) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.x + s.w).toBeLessThanOrEqual(100);
      expect(s.y + s.h).toBeLessThanOrEqual(100);
      expect(s.labelX).toBeGreaterThan(10);
      expect(s.labelX).toBeLessThan(90);
      expect(s.labelY).toBeLessThan(95);
    }
    spots.forEach((a, i) =>
      spots.slice(i + 1).forEach((b) => {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }),
    );
  });

  it("has a picture for every game and every character", () => {
    const names = ["home-island-wide", "home-island-tall", ...ISLAND_GAMES.flatMap((g) => SPECIES.map((s) => islandPicture(g.id, s)))];
    // the names of the files only: a lazy glob loads nothing
    const files = Object.keys(import.meta.glob("/public/renders/home-*.webp"));
    expect(names.filter((n) => !files.includes(`/public/renders/${n}.webp`))).toEqual([]);
  });
});

describe("wordSize — the word of the day fits the notepad", () => {
  it("counts letters that take width, not the marks above and below them", () => {
    expect(wordSize("ปู")).toBe("xl");
    expect(wordSize("เต่า")).toBe("l");
    expect(wordSize("ตุ๊กตา")).toBe("l");
    expect(wordSize("สับปะรด")).toBe("m");
    expect(wordSize("ช่วยเช็ดโต๊ะ")).toBe("s");
    expect(wordSize("ป ป ป")).toBe("l");
  });
});
