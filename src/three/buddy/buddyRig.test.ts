import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BUDDY_LOOKS } from "./buddyLook";
import { findJoint } from "./buddyRig";

/** A tree shaped like Bunny.tsx: root group → rig → feet, arms, head (at 0, 1.03, 0.03). */
function bunnyLike() {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  for (const p of [
    [-0.15, 0.075, 0.07],
    [0.15, 0.075, 0.07],
    [-0.32, 0.69, 0.06],
    [0.32, 0.69, 0.06],
  ]) {
    const g = new THREE.Group();
    g.position.set(p[0], p[1], p[2]);
    rig.add(g);
  }
  const head = new THREE.Group();
  head.position.set(0, 1.03, 0.03);
  head.add(new THREE.Mesh());
  rig.add(head);
  return { root, head };
}

/** Shaped like Friends.tsx Hinge: outer group at the pivot → inner (moving) group → parts. */
function dogLike() {
  const root = new THREE.Group();
  const outer = new THREE.Group();
  outer.position.set(0, 0.5, 0.03);
  const inner = new THREE.Group();
  outer.add(inner);
  root.add(new THREE.Group(), outer);
  return { root, inner };
}

describe("buddyRig.findJoint: attach the talking face to the existing model's head without editing it", () => {
  it("finds the bunny's head group by its rest position", () => {
    const { root, head } = bunnyLike();
    const b = BUDDY_LOOKS.bunny;
    expect(findJoint(root, b.joint, b.jointInner)).toBe(head);
  });

  it("finds the dog's moving head (the hinge's inner group)", () => {
    const { root, inner } = dogLike();
    const d = BUDDY_LOOKS.dog;
    expect(findJoint(root, d.joint, d.jointInner)).toBe(inner);
  });

  it("returns null when the model changed (the caller then falls back to a fixed position)", () => {
    const { root } = bunnyLike();
    expect(findJoint(root, [9, 9, 9], false)).toBeNull();
    expect(findJoint(new THREE.Group(), BUDDY_LOOKS.dog.joint, true)).toBeNull();
  });
});
