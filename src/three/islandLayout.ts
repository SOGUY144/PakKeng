/**
 * Where things stand on the child's island and how the camera sees it. No three.js here: the page places the names of the
 * three parts (แต่งตัว / สัตว์เลี้ยง / สวน) with the same numbers as the scene, so the two can never drift apart.
 * y = 0 is the grass; the camera looks from the front (+Z), a little from above.
 */
type V3 = [number, number, number];

export const SPOT = {
  me: [0, 0, 2.2],
  buddy: [2.2, 0, 2.8],
  nest: [-3.1, 0, 1.5],
  house: [-2.6, 0, -2.5],
  garden: [2.25, 0, -1.7],
} satisfies Record<string, V3>;

/** Pets that stay on the island. The first ones stand in front, where a just-hatched pet is easy to see. */
export const PET_SPOTS: V3[] = [
  [-1.5, 0, 3.5],
  [3.7, 0, 1.6],
  [-3.6, 0, -0.3],
  [0.9, 0, 3.9],
  [3.4, 0, 0.5],
];

/** The whole island, always: names stay on their places. `width` = world units across the stage, `aspect` = its shape in CSS. */
export const ISLAND_VIEW = { target: [0, -0.84, 0] as V3, dir: [0, 0.72, 1] as V3, width: 13.4, fov: 14, aspect: 800 / 560 };

/** A world point in % of the stage. */
export function stagePoint([px, py, pz]: V3): { x: number; y: number } {
  const { target, dir, width, fov, aspect } = ISLAND_VIEW;
  const n = Math.hypot(...dir);
  const [dy, dz] = [dir[1] / n, dir[2] / n]; // dir has no x: the camera stands straight in front
  const t = Math.tan((fov * Math.PI) / 360);
  const [x, y, z] = [px - target[0], py - target[1], pz - target[2]];
  const depth = width / (2 * t * aspect) - (y * dy + z * dz);
  return { x: 50 + (x / (depth * t * aspect)) * 50, y: 50 - ((y * dz - z * dy) / (depth * t)) * 50 };
}

export type IslandTab = "me" | "pets" | "garden";

/** Top middle of each part's name: just in front of the thing it names. */
export const ISLAND_LABELS: { tab: IslandTab; x: number; y: number }[] = [
  { tab: "garden", ...stagePoint([SPOT.garden[0], 0, SPOT.garden[2] + 0.95]) },
  { tab: "pets", ...stagePoint([SPOT.nest[0], 0, SPOT.nest[2] + 0.9]) },
  { tab: "me", ...stagePoint([SPOT.me[0], 0, SPOT.me[2] + 0.5]) },
];
