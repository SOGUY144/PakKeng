import type { PathPlay } from "./todayPath";
import type { AvatarSpecies } from "./schema";

/**
 * Where each game stands on Home's island. The island is a still picture (public/renders/home-island-wide|tall.webp) and
 * every game is its own cut-out on top of it, so a game the teacher turned off is simply not there.
 * The numbers were measured from the 3D scene the pictures were rendered from: change them only with new pictures.
 */

/** The games that stand on the island. The listening game has no place there: Home has never offered it. */
export type IslandPlay = Exclude<PathPlay, "listen">;

/** A game's tap area and the middle-top of its name, in % of the island picture. */
export interface IslandSpot {
  x: number;
  y: number;
  w: number;
  h: number;
  labelX: number;
  labelY: number;
}

export interface IslandGame {
  id: IslandPlay;
  /** The cut-out, in % of the tap area: it is a little larger, because it also holds the game's shadow on the grass. */
  pic: { x: number; y: number; w: number };
  /** On the wide island (tablets and computers). */
  wide: IslandSpot;
  /** On the tall island (phones). */
  tall: IslandSpot;
}

/** In reading order, back to front: also the order of the Tab key. */
export const ISLAND_GAMES: IslandGame[] = [
  { id: "tower", pic: { x: -0.41, y: 0.27, w: 138.08 }, wide: { x: 20.18, y: 10.9, w: 16.24, h: 30.41, labelX: 28.25, labelY: 41.36 }, tall: { x: 13.6, y: 15.06, w: 33.37, h: 16.2, labelX: 30.76, labelY: 31.12 } },
  { id: "plane", pic: { x: 0, y: 0.54, w: 109.47 }, wide: { x: 42.73, y: 20.44, w: 19.37, h: 15.46, labelX: 52.07, labelY: 35.83 }, tall: { x: 51.36, y: 21.05, w: 35.21, h: 7.29, labelX: 68.35, labelY: 27.7 } },
  { id: "balloon", pic: { x: -0.69, y: 0.46, w: 101.39 }, wide: { x: 69.36, y: 17.07, w: 9.78, h: 18.5, labelX: 73.82, labelY: 34.68 }, tall: { x: 61.94, y: 30.53, w: 20.87, h: 10.23, labelX: 71.37, labelY: 40.97 } },
  { id: "kick", pic: { x: -0.4, y: -3.01, w: 114.46 }, wide: { x: 14.0, y: 46.28, w: 16.91, h: 14.02, labelX: 22.22, labelY: 60.87 }, tall: { x: 10.91, y: 48.85, w: 34.4, h: 7.39, labelX: 28.45, labelY: 56.68 } },
  { id: "bakery", pic: { x: 0, y: 0.48, w: 101.99 }, wide: { x: 40.83, y: 42.66, w: 17.05, h: 17.57, labelX: 49.36, labelY: 57.9 }, tall: { x: 12.29, y: 35.3, w: 34.25, h: 9.15, labelX: 29.25, labelY: 43.52 } },
  { id: "gate", pic: { x: 0, y: 0.43, w: 120.38 }, wide: { x: 70.92, y: 39.36, w: 14.34, h: 19.77, labelX: 78.09, labelY: 57.7 }, tall: { x: 57.96, y: 45.19, w: 28.02, h: 10.02, labelX: 71.52, labelY: 55.38 } },
  { id: "frog", pic: { x: -0.63, y: 0.75, w: 101.25 }, wide: { x: 25.95, y: 66.56, w: 10.87, h: 11.24, labelX: 31.12, labelY: 78.45 }, tall: { x: 16.69, y: 63.22, w: 21.96, h: 5.88, labelX: 27.57, labelY: 69.34 } },
  { id: "runner", pic: { x: -0.91, y: 0.57, w: 101.82 }, wide: { x: 50.34, y: 62.59, w: 7.47, h: 14.7, labelX: 53.7, labelY: 77.88 }, tall: { x: 42.66, y: 72.98, w: 16.47, h: 8.4, labelX: 50.0, labelY: 81.94 } },
  { id: "train", pic: { x: -0.56, y: 0.59, w: 109.4 }, wide: { x: 65.63, y: 62.34, w: 12.29, h: 14.19, labelX: 71.5, labelY: 77.03 }, tall: { x: 62.09, y: 61.78, w: 20.44, h: 6.11, labelX: 71.54, labelY: 67.97 } },
];

/** These games show the child's own character, so there is one picture per character. */
const WITH_CHARACTER: IslandPlay[] = ["tower", "plane", "balloon", "runner"];

export function islandPicture(id: IslandPlay, species: AvatarSpecies): string {
  return WITH_CHARACTER.includes(id) ? `home-${id}-${species}` : `home-${id}`;
}

/** Position of a game as CSS variables: the name is placed inside the tap area's box, so tapping the name works too. */
export function spotVars(g: IslandGame): Record<string, string> {
  const side = (p: string, s: IslandSpot) => ({
    [`--${p}x`]: `${s.x}%`,
    [`--${p}y`]: `${s.y}%`,
    [`--${p}w`]: `${s.w}%`,
    [`--${p}h`]: `${s.h}%`,
    [`--${p}lx`]: `${(((s.labelX - s.x) / s.w) * 100).toFixed(1)}%`,
    [`--${p}ly`]: `${(((s.labelY - s.y) / s.h) * 100).toFixed(1)}%`,
  });
  return { ...side("w", g.wide), ...side("t", g.tall), "--px": `${g.pic.x}%`, "--py": `${g.pic.y}%`, "--pw": `${g.pic.w}%` };
}

export type WordSize = "xl" | "l" | "m" | "s";

/** How big the word of the day can be on the notepad. Vowels and tone marks above or below a letter take no width. */
export function wordSize(text: string): WordSize {
  const letters = text.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s]/g, "").length;
  return letters <= 2 ? "xl" : letters <= 4 ? "l" : letters <= 6 ? "m" : "s";
}
