import * as THREE from "three";

/** The ground of the child's island: the same rounded, uneven outline and sand paths as the island on Home. */
const OUTLINE: [number, number][] = [[1, 0.05], [0.82, 0.62], [0.35, 0.93], [-0.2, 0.95], [-0.72, 0.78], [-1, 0.18], [-0.93, -0.45], [-0.5, -0.88], [0.05, -0.98], [0.6, -0.86], [0.95, -0.42]];

/** A flat-topped slab of that outline (half sizes rx × rz), top at y = bevel, going down by `depth`. */
export function slab(rx: number, rz: number, depth: number, bevel: number): THREE.BufferGeometry {
  const pts = OUTLINE.map(([x, z]) => new THREE.Vector3(x * rx, z * rz, 0));
  const line = new THREE.CatmullRomCurve3(pts, true, "centripetal").getPoints(120);
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line.map((p) => new THREE.Vector2(p.x, p.y))), {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 5,
    curveSegments: 1,
  });
  g.rotateX(Math.PI / 2);
  return g;
}

/** A flat path of width `w` along points on the grass, with a round far end where it does not join another. */
export function path(points: [number, number][], w: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
  const n = 60;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    const t = curve.getTangentAt(i / n);
    const l = Math.hypot(t.x, t.z) || 1;
    const [sx, sz] = [(-t.z / l) * (w / 2), (t.x / l) * (w / 2)];
    pos.push(p.x + sx, 0, p.z + sz, p.x - sx, 0, p.z - sz);
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
