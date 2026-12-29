import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ISLAND_LABELS, ISLAND_VIEW, PET_SPOTS, SPOT, stagePoint } from "./islandLayout";

describe("the child's island: places on the picture", () => {
  it("puts a point where the scene's camera sees it", () => {
    const { target, dir, width, fov, aspect } = ISLAND_VIEW;
    const cam = new THREE.PerspectiveCamera(fov, aspect, 1, 200);
    const d = width / (2 * Math.tan((fov * Math.PI) / 360) * aspect);
    cam.position.set(...dir).normalize().multiplyScalar(d).add(new THREE.Vector3(...target));
    cam.lookAt(...target);
    cam.updateMatrixWorld();
    for (const p of [SPOT.me, SPOT.nest, SPOT.garden, [2, 1.5, -3] as [number, number, number]]) {
      const v = new THREE.Vector3(...p).project(cam);
      const s = stagePoint(p);
      expect(s.x).toBeCloseTo(50 + v.x * 50, 3);
      expect(s.y).toBeCloseTo(50 - v.y * 50, 3);
    }
  });

  it("keeps the three names on the picture and apart from each other", () => {
    expect(ISLAND_LABELS.map((l) => l.tab).sort()).toEqual(["garden", "me", "pets"]);
    for (const l of ISLAND_LABELS) {
      expect(l.x).toBeGreaterThan(12);
      expect(l.x).toBeLessThan(88);
      expect(l.y).toBeLessThan(90);
    }
    ISLAND_LABELS.forEach((a, i) => ISLAND_LABELS.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) > 20 || Math.abs(a.y - b.y) > 9).toBe(true)));
  });

  it("has room for every pet the child can have besides the one that comes along", () => {
    expect(PET_SPOTS.length).toBeGreaterThanOrEqual(5);
  });
});
