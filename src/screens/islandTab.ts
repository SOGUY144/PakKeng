import type { IslandTab } from "../three/islandLayout";
import { navigate } from "../lib/router";

let first: IslandTab = "pets";

/** Go to the island with one of its pages already open ("ไปลองใส่" → the wardrobe). */
export function goToIsland(tab: IslandTab): void {
  first = tab;
  navigate("island");
}

export const firstIslandTab = (): IslandTab => first;

/** Used once: the next visit opens on the pets again. */
export function forgetIslandTab(): void {
  first = "pets";
}
