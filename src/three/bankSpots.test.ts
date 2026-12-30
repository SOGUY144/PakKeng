import { describe, expect, it } from "vitest";
import { bankPlace } from "./bankSpots";

const FRIENDS = ["dog", "crab", "fish", "bird", "turtle"];

describe("bankPlace — friends round the frog at the end", () => {
  it("nobody stands inside the frog or another friend, however many heard", () => {
    for (let n = 1; n <= FRIENDS.length; n++) {
      const all = [{ x: 0, z: 0 }, ...FRIENDS.slice(0, n).map((_, i) => bankPlace(i, FRIENDS.slice(0, n)))];
      for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) expect(Math.hypot(all[a].x - all[b].x, all[a].z - all[b].z), `${n}: ${a}-${b}`).toBeGreaterThan(0.65);
    }
  });
  it("one friend alone stands beside the frog", () => {
    for (const id of FRIENDS) expect(Math.abs(bankPlace(0, [id]).x)).toBeGreaterThan(0.7);
  });
});
