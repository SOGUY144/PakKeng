import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { frameOf } from "./viewFrame";

describe("frameOf", () => {
  it("is the part beside the notepad", () => {
    expect(frameOf(1280, 900, { left: 424, top: 96, right: 26, bottom: 24 })).toEqual({ x: 424, y: 96, width: 830, height: 780 });
  });
  it("is off without insets, or when nothing would be left", () => {
    expect(frameOf(1280, 900, { left: 0, top: 0, right: 0, bottom: 0 })).toBeNull();
    expect(frameOf(500, 300, { left: 424, top: 96, right: 26, bottom: 24 })).toBeNull();
  });
  it("puts what the camera looks at in the middle of the uncovered part", () => {
    const f = frameOf(1280, 900, { left: 424, top: 96, right: 26, bottom: 24 })!;
    const cam = new THREE.PerspectiveCamera(34, f.width / f.height, 0.1, 100);
    cam.position.set(0, 0, 10);
    cam.setViewOffset(f.width, f.height, -f.x, -f.y, 1280, 900);
    cam.updateMatrixWorld();
    const p = new THREE.Vector3(0, 0, 0).project(cam);
    expect(((p.x + 1) / 2) * 1280).toBeCloseTo(424 + 830 / 2);
    expect(((1 - p.y) / 2) * 900).toBeCloseTo(96 + 780 / 2);
  });
});
