/** Places on the far bank at the end of the frog's round, from the frog's own (x 0, z 0): beside it first, one behind it last. */
const PLACES = [
  { x: 0.85, z: -0.35 },
  { x: -0.85, z: -0.35 },
  { x: 1.5, z: -0.6 },
  { x: -1.5, z: -0.6 },
  { x: 0.3, z: -1.35 },
];

/**
 * Where friend `slot` of the ones that heard the child stands: nobody stands inside the frog. The fish stays in the water in
 * front of the bank, so it always takes a place at the side.
 */
export function bankPlace(slot: number, ids: readonly string[]): { x: number; z: number } {
  const order = [...ids.filter((id) => id === "fish"), ...ids.filter((id) => id !== "fish")];
  const p = PLACES[order.indexOf(ids[slot]) % PLACES.length];
  return ids[slot] === "fish" ? { x: p.x, z: 0.68 } : p;
}
