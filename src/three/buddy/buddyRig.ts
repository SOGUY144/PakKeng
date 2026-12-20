import type { Object3D } from "three";

const EPS = 1e-4;

/**
 * Finds the group of an existing model that sits at `rest` (its head joint) so the talking face can be portalled into it
 * and follow every head move, without editing the model's file. `inner` = the moving part is the joint's first child
 * (Friends.tsx Hinge). Returns null if the model no longer has such a joint; the caller then uses a fixed position.
 * Runs once per mount (never per frame).
 */
export function findJoint(root: Object3D, rest: readonly [number, number, number], inner: boolean): Object3D | null {
  let hit: Object3D | null = null;
  root.traverse((o) => {
    if (hit || o === root || o.type !== "Group") return;
    const p = o.position;
    if (Math.abs(p.x - rest[0]) < EPS && Math.abs(p.y - rest[1]) < EPS && Math.abs(p.z - rest[2]) < EPS) hit = o;
  });
  const found = hit as Object3D | null;
  if (!found) return null;
  if (!inner) return found;
  const child = found.children[0];
  return child && child.type === "Group" ? child : null;
}
