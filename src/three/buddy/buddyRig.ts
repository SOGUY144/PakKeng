import type { Object3D } from "three";

const EPS = 1e-4;
type V3 = readonly [number, number, number];

function at(o: Object3D, p: V3): boolean {
  return Math.abs(o.position.x - p[0]) < EPS && Math.abs(o.position.y - p[1]) < EPS && Math.abs(o.position.z - p[2]) < EPS;
}

/**
 * Finds the group of an existing model that sits at `rest` (its head joint) so the talking face can be portalled into it
 * and follow every head move, without editing the model's file. `inner` = the moving part is the joint's first child
 * (Friends.tsx Hinge). Returns null if the model no longer has such a joint; the caller then uses a fixed position.
 * Runs once per mount (never per frame).
 */
export function findJoint(root: Object3D, rest: V3, inner: boolean): Object3D | null {
  let hit: Object3D | null = null;
  root.traverse((o) => {
    if (hit || o === root || o.type !== "Group") return;
    if (at(o, rest)) hit = o;
  });
  const found = hit as Object3D | null;
  if (!found) return null;
  if (!inner) return found;
  const child = found.children[0];
  return child && child.type === "Group" ? child : null;
}

/**
 * Finds one mesh of the model inside `joint` by its rest position (any depth), e.g. the bunny's round nose or the dog's
 * ink smile, so this scene can swap it on its own copy (visible = false). The model's file is unchanged; null = not found
 * (the swap is then skipped). Call before anything of ours is portalled into the joint.
 */
export function findPart(joint: Object3D, rest: V3): Object3D | null {
  let hit: Object3D | null = null;
  joint.traverse((o) => {
    if (hit || o === joint || o.type !== "Mesh") return;
    if (at(o, rest)) hit = o;
  });
  return hit;
}
