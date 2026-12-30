import { useThree } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DOORS } from "../../data/doors";
import type { AvatarSpecies } from "../../data/schema";
import { routeById } from "../../data/routes";
import { TRIPS } from "../../data/trips";
import { useKit } from "../kitContext";
import { CAKE_TOP, COUNTER_TOP } from "../models/bakeryLayout";
import { Cake, Counter, ShopBack, Topping } from "../models/Bakery";
import { Balloon } from "../models/Balloon";
import { pinShape, placeGeometry } from "../models/balloonPlaces";
import { Bunny } from "../models/Bunny";
import { rainbowArch } from "../models/CloudTower";
import { bunnyDrive, type BunnyPose } from "../models/drives";
import { Goal, Pitch, SoccerBall, Stands, type CrowdDrive, type NetDrive } from "../models/Football";
import { Friend, type FriendKind, type FriendPose } from "../models/Friends";
import { Frog, type FrogPose } from "../models/Frog";
import { Gate, type GateDrive } from "../models/Gate";
import { lookOf } from "../models/gateLook";
import { Airplane, Hailstone, MoodCloud } from "../models/Sky";
import { COCKPIT, moodDrive } from "../models/skyDrives";
import { Locomotive, Sleepers, Wagon } from "../models/Train";
import { beachGeo, bigTreeGeo } from "../models/trainShapes";
import { railGeometry } from "../models/trainTrack";
import { C } from "../palette";
import { BlobShadow, Field, FitCamera, Lights } from "../parts";
import * as S from "../shapes";
import type { PickSpec } from "../spec";
import { useFrameAspect } from "../viewFrame";
import { FerrisWheel, MushroomHouse, StopFlag } from "./RunnerWorld";

type V3 = [number, number, number];
type XZ = [number, number];
interface Item {
  x: number;
  z: number;
  y?: number;
  s?: number;
  ry?: number;
}
/** One choice: its label stands at `at`; the child may also tap the thing itself, `w` × `h` (world units) above that spot. */
interface Spot {
  at: V3;
  w: number;
  h: number;
  /** The thing's middle, when the label is not under it. */
  dx?: number;
}

interface Ctx extends Omit<PickSpec, "species"> {
  species: AvatarSpecies | undefined;
  /** Upright view: the choices stand in two short rows or closer together. */
  tall: boolean;
}
const PickCtx = createContext<Ctx | null>(null);
function usePick(): Ctx {
  const p = useContext(PickCtx);
  if (!p) throw new Error("usePick must be used inside PickWorld");
  return p;
}

const FOV = 30;

/** Fits the view and writes where each choice stands on the page into its button (the scene does not move, so once per size). */
function View({ target, dir, w, h, spots }: { target: V3; dir: V3; w: number; h: number; spots: Record<string, Spot> }) {
  const { listRef } = usePick();
  const aspect = useFrameAspect();
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const key = JSON.stringify([target, dir, w, h, spots]);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    camera.updateMatrixWorld();
    const px = (x: number, y: number, z: number): XZ => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height];
    };
    list.dispatchEvent(new Event("placed"));
    // after React has laid the labels over the scene, so their widths are the real ones
    const id = requestAnimationFrame(() => {
      for (const [name, { at, w: bw, h: bh, dx = 0 }] of Object.entries(spots)) {
        const btn = list.querySelector<HTMLElement>(`[data-pick="${name}"]`);
        const label = btn?.querySelector<HTMLElement>(".gs__choice-label");
        if (!btn || !label) continue;
        const [x, y] = px(...at);
        const [x0, y0] = px(at[0] + dx - bw / 2, at[1] + bh, at[2]);
        const [x1] = px(at[0] + dx + bw / 2, at[1], at[2]);
        const half = label.offsetWidth / 2;
        const cx = Math.min(Math.max(x, half + 6), width - half - 6);
        const left = Math.max(4, Math.min(x0, cx - half));
        const top = Math.max(0, y0);
        Object.assign(btn.style, {
          left: `${left}px`,
          top: `${top}px`,
          width: `${Math.min(width - 4, Math.max(x1, cx + half)) - left}px`,
          height: `${y + label.offsetHeight / 2 - top}px`,
        });
        Object.assign(label.style, { left: `${cx - left}px`, top: `${y - top}px` });
      }
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for the view and the spots
  }, [camera, listRef, aspect, width, height, key]);
  return <FitCamera target={target} dir={dir} width={w} height={h} fov={FOV} />;
}

const rnd = (seed: number) => {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
};
function spread(seed: number, n: number, x0: number, x1: number, z0: number, z1: number, s0: number, s1: number, avoid: V3[] = []): Item[] {
  const r = rnd(seed);
  const out: Item[] = [];
  for (let t = 0; out.length < n && t < n * 50; t++) {
    const x = x0 + (x1 - x0) * r();
    const z = z0 + (z1 - z0) * r();
    if (avoid.some(([a, b, d]) => Math.hypot(a - x, b - z) < d)) continue;
    out.push({ x, z, s: s0 + (s1 - s0) * r(), ry: r() * 6 });
  }
  return out;
}

/** The child's own character. */
function Hero({ pose = "wave", at, ry = 0, s = 1, shadow = true }: { pose?: BunnyPose; at: V3; ry?: number; s?: number; shadow?: boolean }) {
  const { reduced, outfit, species } = usePick();
  const drive = useRef(bunnyDrive({ pose, reduced }));
  return (
    <>
      <group position={at} rotation-y={ry} scale={s}>
        <Bunny drive={drive} outfit={outfit} species={species} />
      </group>
      {shadow ? <BlobShadow at={at} size={[0.95 * s, 0.78 * s]} /> : null}
    </>
  );
}

function Pal({ kind, at, ry = 0, s = 1 }: { kind: FriendKind; at: V3; ry?: number; s?: number }) {
  const { reduced } = usePick();
  const pose = useRef<FriendPose>({ listening: true, happy: 0, asking: 0, reduced });
  return (
    <>
      <group position={at} rotation-y={ry} scale={s}>
        <Friend kind={kind} pose={pose} />
      </group>
      {kind === "fish" ? null : <BlobShadow at={at} size={[0.95 * s, 0.8 * s]} />}
    </>
  );
}

function Ground({ color = C.grass }: { color?: string }) {
  const kit = useKit();
  return <mesh geometry={kit.geo("pick-ground", () => new THREE.PlaneGeometry(160, 120))} material={kit.clay(color)} rotation-x={-Math.PI / 2} position={[0, 0, -20]} receiveShadow />;
}

function Many({ id, make, items, cast = true }: { id: string; make: () => THREE.BufferGeometry; items: Item[]; cast?: boolean }) {
  const kit = useKit();
  return <Field geometry={kit.geo(id, make)} items={items} castShadow={cast} />;
}
const Flowers = ({ pink, white }: { pink: Item[]; white: Item[] }) => (
  <>
    <Many id="flower-pink" make={() => S.flower(C.pink)} cast={false} items={pink} />
    <Many id="flower-white" make={() => S.flower(C.white)} cast={false} items={white} />
  </>
);
const Hills = ({ z = -12, y = -0.4 }: { z?: number; y?: number }) => (
  <Many
    id="hill"
    make={S.hill}
    cast={false}
    items={[
      { x: -13, y, z, s: 4.6 },
      { x: -5, y, z: z - 3, s: 5.4 },
      { x: 4, y, z: z - 2, s: 4.8 },
      { x: 12, y, z, s: 5 },
      { x: 20, y, z: z - 3, s: 5.5 },
      { x: -21, y, z: z - 2, s: 5 },
    ]}
  />
);
/** [x, y, z, size]; `flat` = a bank of cloud rather than a puff. */
function Clouds({ items, flat = false }: { items: [number, number, number, number][]; flat?: boolean }) {
  const kit = useKit();
  return (
    <>
      {items.map(([x, y, z, s], i) => (
        <mesh
          key={i}
          geometry={kit.geo("cloud", S.cloud)}
          material={kit.clay(C.white, { vertexColors: true, emissive: "#ffffff", emissiveIntensity: 0.3 })}
          position={[x, y, z]}
          scale={flat ? [s * 1.5, s * 0.75, s] : s}
          rotation-y={i}
        />
      ))}
    </>
  );
}

const curveOf = (pts: XZ[]) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
function ribbon(points: XZ[], width: number, y: number): THREE.BufferGeometry {
  const c = curveOf(points);
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const p = c.getPointAt(i / n);
    const t = c.getTangentAt(i / n);
    const l = Math.hypot(t.x, t.z) || 1;
    const ox = ((-t.z / l) * width) / 2;
    const oz = ((t.x / l) * width) / 2;
    pos.push(p.x + ox, y, p.z + oz, p.x - ox, y, p.z - oz);
    if (i) {
      const a = (i - 1) * 2;
      const b = i * 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function Way({ id, pts, w = 1 }: { id: string; pts: XZ[]; w?: number }) {
  const kit = useKit();
  const { tall } = usePick();
  const k = `pick-way-${id}-${tall ? "t" : "w"}`;
  return (
    <>
      <mesh geometry={kit.geo(`${k}e`, () => ribbon(pts, w * 1.22, 0.012))} material={kit.clay(C.pathEdge)} receiveShadow />
      <mesh geometry={kit.geo(k, () => ribbon(pts, w, 0.024))} material={kit.clay(C.path)} receiveShadow />
    </>
  );
}

function CakeStand() {
  const kit = useKit();
  const cream = kit.clay("#fffaf2");
  return (
    <>
      <mesh geometry={kit.cylinder(0.3, 0.42, 0.08, 32)} material={cream} position={[0, 0.04, 0]} castShadow receiveShadow />
      <mesh geometry={kit.cylinder(0.09, 0.13, 0.26, 20)} material={cream} position={[0, 0.18, 0]} castShadow />
      <mesh geometry={kit.cylinder(0.72, 0.66, 0.06, 40)} material={kit.clay("#a8e3c8")} position={[0, 0.33, 0]} castShadow receiveShadow />
    </>
  );
}

function BakeryPick() {
  const { tall, tier } = usePick();
  const X = tall ? 0.86 : 1.25;
  const cakes = [
    { x: -X, kinds: ["strawberry", "cherry"] as const },
    { x: X, kinds: ["strawberry", "cream", "cherry"] as const },
  ];
  return (
    <>
      <Lights tier={tier} sun={[-2, 9, 3.5]} box={5} intensity={2.3} hemi={1.6} />
      <View target={[0, tall ? 1.05 : 1.22, 0]} dir={[0, 0.24, 1]} w={tall ? 3.45 : 5.5} h={4.2} spots={{ word: { at: [-X, 0.12, 1], w: X * 1.8, h: 2 }, phrase: { at: [X, 0.12, 1], w: X * 1.8, h: 2 } }} />
      <group scale={[1.5, 1, 1]}>
        <ShopBack shelfX={0} />
      </group>
      <group scale={[2, 1, 1]}>
        <Counter />
      </group>
      <Hero at={[0, tall ? 0.62 : 0.32, -0.85]} s={tall ? 0.72 : 0.85} shadow={false} />
      {tall ? null : (
        <>
          <Pal kind="turtle" at={[-2.3, 0.92, -1]} ry={0.3} s={0.95} />
          <Pal kind="dog" at={[2.3, 0.72, -1]} ry={-0.3} s={0.95} />
        </>
      )}
      {cakes.map(({ x, kinds }) => (
        <group key={x} position={[x, COUNTER_TOP, 0.35]}>
          <CakeStand />
          <group position-y={0.36}>
            <Cake />
            {kinds.map((k, i) => (
              <group key={i} position={[(i - (kinds.length - 1) / 2) * 0.32, CAKE_TOP, kinds.length === 3 && i === 1 ? 0.1 : 0]} scale={1.15}>
                <Topping kind={k} />
              </group>
            ))}
          </group>
        </group>
      ))}
    </>
  );
}

function Pilot({ at, s, rz }: { at: V3; s: number; rz: number }) {
  const { reduced, outfit, species } = usePick();
  const drive = useRef(bunnyDrive({ pose: "wave", reduced }));
  return (
    <group position={at} rotation-z={rz} scale={s}>
      <Airplane>
        <group position={COCKPIT} scale={0.42} rotation-y={0.55}>
          <Bunny drive={drive} outfit={outfit} species={species} />
        </group>
      </Airplane>
    </group>
  );
}
function Mood({ at, mood, s }: { at: V3; mood: number; s: number }) {
  const drive = useRef(moodDrive({ mood }));
  return (
    <group position={at} scale={s}>
      <MoodCloud drive={drive} />
    </group>
  );
}

function PlanePick() {
  const kit = useKit();
  const { tall, tier, hail } = usePick();
  const up = tall ? 1.45 : 1.5;
  const down = tall ? -1.15 : -1.05;
  const x0 = tall ? -0.85 : -1.75;
  const x1 = tall ? 1.05 : 1.75;
  const ps = tall ? 0.86 : 1.15;
  const cs = tall ? 0.72 : 0.95;
  const sea = useMemo(() => {
    const r = rnd(7);
    return Array.from({ length: 26 }, (_, i): [number, number, number, number] => [-15 + i * 1.2 + r(), (tall ? -4.3 : -4.15) + r() * 0.5, -1.5 - r() * 4, 1.7 + r()]);
  }, [tall]);
  const row = { w: tall ? 3.9 : 6.4, h: 2.1, dx: (x0 + x1) / 2 - x0 - 0.1 };
  return (
    <>
      <Lights tier={tier} sun={[-3, 8, 7]} box={7} intensity={2.3} hemi={1.6} />
      <View target={[0, 0, 0]} dir={[0, 0.06, 1]} w={tall ? 4.6 : 7.4} h={tall ? 6.2 : 6.3} spots={{ easy: { at: [x0 + 0.1, up - 0.62, 0.6], ...row }, adventure: { at: [x0 + 0.1, down - 0.62, 0.6], ...row } }} />
      <Clouds
        items={[
          [-7, 3.4, -7, 1.5],
          [6.5, 3.9, -8, 1.7],
          [0.5, 4.3, -9, 1.2],
          [-9, 0.3, -8, 1.3],
          [8.5, 0.2, -7, 1.2],
        ]}
      />
      <Clouds flat items={sea} />
      <mesh geometry={kit.geo("tower-goal-rainbow", () => rainbowArch(kit.seg))} material={kit.clay(C.white, { vertexColors: true })} position={[x1, up - 0.75, -1]} scale={tall ? 0.85 : 1.1} />
      <Pilot at={[x0, up, 0]} s={ps} rz={0.06} />
      <Mood at={[x1, up, 0]} mood={1} s={cs} />
      <Pilot at={[x0, down, 0]} s={ps} rz={0.14} />
      <Mood at={[x1 + 0.1, down + 0.35, 0]} mood={0} s={cs} />
      {/* hail stands for the plan's nasal words: none in the picture when the plan has them off */}
      {(hail
        ? [
            [-0.95, -0.5, 0.3, 0.75],
            [0, -0.95, 0.4, 0.62],
            [0.95, -0.6, 0.2, 0.7],
          ]
        : []
      ).map(([x, y, z, s], i) => (
        <group key={i} position={[x1 + x * (tall ? 0.7 : 1), down + y * (tall ? 0.8 : 1), z]} scale={s * (tall ? 0.8 : 1)}>
          <Hailstone />
        </group>
      ))}
    </>
  );
}

function BalloonPick() {
  const kit = useKit();
  const { tall, tier, outfit, species } = usePick();
  const clay = kit.clay(C.white, { vertexColors: true });
  const rider = useRef(bunnyDrive({ pose: "ride" }));
  const s = tall ? 0.72 : 0.95;
  const T: V3 = tall ? [-1.75, 0, -0.6] : [-3.35, 0, -0.6];
  const L: V3 = tall ? [1.75, 0, -0.6] : [3.35, 0, -0.6];
  const K: V3 = tall ? [0, 2.5, -2.4] : [0, 1.35, -2.6];
  const B: V3 = [0, tall ? 0.35 : 0.45, 1.6];
  const side = tall ? 0.75 : 1.15;
  const pins: { id: string; at: V3; n: number; bend: number }[] = [
    { id: "treehouse", at: [T[0] + side, 3.75 * s, 0.4], n: 9, bend: 0.9 },
    { id: "lighthouse", at: [L[0] - side, 3.75 * s, 0.4], n: 9, bend: 0.9 },
    { id: "cloud-castle", at: [0, K[1] + 3.6 * s + 0.1, K[2] + 1], n: 6, bend: 0.2 },
  ];
  const trail = (to: V3, n: number, bend: number) => {
    const a = new THREE.Vector3(B[0], B[1] + 1.4, B[2] - 0.4);
    const b = new THREE.Vector3(...to);
    const c = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, bend, 0)), b);
    return Array.from({ length: n }, (_, i) => c.getPoint((i + 1.6) / (n + 1.6)));
  };
  const seaX = tall ? 13.6 : 16.4;
  return (
    <>
      <fog attach="fog" args={["#dff1ee", 18, 60]} />
      <Lights tier={tier} sun={[-4, 10, 8]} box={9} />
      <View
        target={[0, tall ? 2.9 : 2.75, 0]}
        dir={[0, 0.1, 1]}
        w={tall ? 5.3 : 9.2}
        h={tall ? 7.2 : 6.9}
        spots={{
          treehouse: { at: [T[0], 0.35, 0.6], w: 2.4 * s, h: 3.2 * s },
          lighthouse: { at: [L[0], 0.35, 0.6], w: 2.4 * s, h: 3.2 * s },
          "cloud-castle": { at: [0, K[1] + 2.65 * s, K[2] + 0.9], w: 2.4 * s, h: 1.6 * s },
        }}
      />
      <Ground />
      <mesh geometry={kit.geo("pick-sea", () => new THREE.CircleGeometry(14, 60))} material={kit.clay(C.water, { roughness: 0.3 })} rotation-x={-Math.PI / 2} position={[seaX, 0.02, -7]} receiveShadow />
      <mesh geometry={kit.geo("pick-sand", () => new THREE.CircleGeometry(14.9, 60))} material={kit.clay(C.path)} rotation-x={-Math.PI / 2} position={[seaX, 0.01, -7]} receiveShadow />
      <Hills />
      <Many
        id="tree"
        make={S.tree}
        items={[
          { x: T[0] - 2.2, z: -2.5, s: 1.3 },
          { x: T[0] - 3.6, z: -0.8, s: 1.2, ry: 2 },
          { x: T[0] + 1.9, z: -4, s: 1, ry: 1 },
          { x: 1.2, z: -5.5, s: 1, ry: 3 },
          { x: -7.8, z: 0.6, s: 1.3 },
        ]}
      />
      <Many
        id="bush"
        make={S.bush}
        items={[
          { x: T[0] - 1.2, z: 0.4, s: 0.9 },
          { x: T[0] + 0.9, z: -0.4, s: 0.7, ry: 2 },
          { x: -6.6, z: 1.2, s: 1 },
          { x: 1.4, z: -3, s: 0.9 },
        ]}
      />
      <Many
        id="rock"
        make={S.rock}
        items={[
          { x: L[0] + 1.1, z: 0.6, s: 0.9 },
          { x: L[0] - 0.95, z: 0.3, s: 0.7, ry: 2 },
        ]}
      />
      <Flowers pink={spread(3, 14, -8, 1.6, -1.5, 3.4, 0.9, 1.3, [[0, 1.6, 1]])} white={spread(9, 12, -8, 1.8, -2, 3.4, 0.9, 1.2, [[0, 1.6, 1]])} />
      <Clouds
        items={[
          [-7.5, 6, -9, 1.5],
          [7.5, 6.4, -9, 1.7],
          [-4, 7.4, -11, 1.3],
          [11, 4.6, -9, 1.2],
          [-11, 4.2, -9, 1.3],
        ]}
      />
      {(
        [
          ["treehouse", T],
          ["lighthouse", L],
          ["cloud-castle", K],
        ] as const
      ).map(([id, p]) => (
        <mesh key={id} geometry={kit.geo(`balloon-place-${id}`, () => placeGeometry(id))} material={clay} position={[p[0] - 2 * s, p[1], p[2] + 0.3]} scale={s} castShadow receiveShadow />
      ))}
      {pins.map(({ id, at, n, bend }) => (
        <group key={id}>
          <mesh geometry={kit.geo("balloon-pin", pinShape)} material={clay} position={at} scale={1.15} />
          {trail(at, n, bend).map((v, i) => (
            <mesh key={i} geometry={kit.sphereLo()} material={kit.basic("#ffffff")} position={v} scale={0.055} />
          ))}
        </group>
      ))}
      <mesh geometry={kit.cylinder(0.62, 0.72, 0.12, 32)} material={kit.clay(C.wood)} position={[0, 0.06, B[2]]} receiveShadow castShadow />
      <group position={B} scale={tall ? 0.85 : 1.05}>
        <Balloon bunny={rider} outfit={outfit} species={species} reduced colors={["#ff9cbc", "#ffd877", "#fffaf2"]} parcel={TRIPS[0].gift} />
      </group>
    </>
  );
}

function RunnerPick() {
  const { tall, tier } = usePick();
  const wheel = useRef<THREE.Group>(null);
  const fl = routeById("flower");
  const mu = routeById("mushroom");
  const l: XZ = tall ? [-1.55, -4.2] : [-3, -3.1];
  const r: XZ = tall ? [1.65, -3] : [3.1, -2.6];
  const left: XZ[] = [[0, 12], [0, 2.6], [-0.5, 1.2], [l[0] * 0.85, -0.4], [l[0] * 1.05, -1.7], [l[0], l[1] + 0.7]];
  const right: XZ[] = [[0, 12], [0, 2.6], [0.5, 1.2], [r[0] * 0.85, -0.2], [r[0] * 1.05, -1.3], [r[0], r[1] + 0.8]];
  const avoid: V3[] = [...curveOf(left).getSpacedPoints(24), ...curveOf(right).getSpacedPoints(24)].map((p): V3 => [p.x, p.z, 0.85]).concat([[...l, 1.6], [...r, 1.7]]);
  const flags = (pts: XZ[], side: number, color: string) =>
    [0.7, 0.79, 0.88].map((u) => {
      const p = curveOf(pts).getPointAt(u);
      const t = curveOf(pts).getTangentAt(u);
      return (
        <group key={color + u} position={[p.x - t.z * 0.68 * side, 0, p.z + t.x * 0.68 * side]} scale={0.6}>
          <StopFlag color={color} />
        </group>
      );
    });
  return (
    <>
      <fog attach="fog" args={["#e4f3e6", 22, 60]} />
      <Lights tier={tier} sun={[-4, 10, 7]} box={9} />
      <View
        target={[0, tall ? 0.75 : 0.9, tall ? -0.6 : -0.3]}
        dir={[0, tall ? 0.62 : 0.46, 1]}
        w={tall ? 5.4 : 9.4}
        h={tall ? 7 : 6.6}
        spots={{ flower: { at: [l[0], 0, l[1] + 1.15], w: tall ? 2.4 : 3, h: 3 }, mushroom: { at: [r[0], 0, r[1] + 1.15], w: tall ? 2.4 : 3, h: 2.6 } }}
      />
      <Ground />
      <Hills z={-14} />
      <Way id="left" pts={left} />
      <Way id="right" pts={right} />
      <group position={[l[0], 0, l[1]]} rotation-y={0.2} scale={tall ? 0.82 : 1.05}>
        <FerrisWheel wheel={wheel} color={fl.flag} deep={fl.flagDeep} />
      </group>
      <group position={[r[0], 0, r[1]]} rotation-y={-0.25} scale={tall ? 0.85 : 1.12}>
        <MushroomHouse color={mu.flag} deep={mu.flagDeep} />
      </group>
      {flags(left, 1, fl.flag)}
      {flags(right, -1, mu.flag)}
      <Flowers pink={spread(5, 26, -7.5, -0.6, -5, 3.5, 1, 1.5, avoid)} white={spread(6, 18, -7.5, -0.6, -5, 3.5, 1, 1.4, avoid)} />
      <Many id="mushroom" make={S.mushroom} items={spread(8, 13, 0.9, 7.5, -5, 3.2, 0.8, 1.3, avoid)} />
      <Many id="log" make={S.log} items={spread(15, 3, 1.4, 6, -2, 2.6, 0.7, 0.9, avoid)} />
      <Many id="tree" make={S.tree} items={[...spread(12, 8, 2, 11, -9, -5, 1, 1.5, avoid), ...spread(13, 6, -11, -4, -9, -6, 1, 1.4, avoid), { x: 6.3, z: 0, s: 1.2 }, { x: -6.6, z: -0.5, s: 1.2 }]} />
      <Clouds
        items={[
          [-8, 6.2, -14, 1.6],
          [2, 7, -15, 1.7],
          [9, 6, -14, 1.5],
        ]}
      />
      <Hero at={[0, 0, tall ? 2.7 : 2.5]} ry={0.25} s={tall ? 0.85 : 1} />
    </>
  );
}

function TrainPick() {
  const kit = useKit();
  const { tall, tier, reduced, outfit, species } = usePick();
  const clay = kit.clay(C.white, { vertexColors: true });
  const rail = kit.clay("#9a94a3", { roughness: 0.5 });
  const driver = useRef(bunnyDrive({ pose: "wave", reduced }));
  const X = tall ? 1.35 : 2.9;
  const Z = tall ? -3.4 : -2.4;
  const T = useMemo(() => {
    const mk = (s: number) => curveOf([[0, 7], [0, 3.4], [0, 2.2], [s * X * 0.55, 0.5], [s * X, Z + 1.3], [s * X, Z - 0.6]]);
    const l = mk(-1);
    const r = mk(1);
    const at = (c: THREE.CatmullRomCurve3, u: number) => {
      const p = c.getPointAt(u);
      const t = c.getTangentAt(u);
      return { x: p.x, z: p.z, yaw: Math.atan2(-t.x, -t.z) };
    };
    return { l: railGeometry(l, 0, 1), r: railGeometry(r, 0.38, 1), wl: at(l, 0.8), wr: at(r, 0.8), lo: at(l, tall ? 0.36 : 0.33) };
  }, [X, Z, tall]);
  const clear: V3[] = [[0, 3, 1.4], [-X, Z, 2.2], [X, Z, 2.2], [-X * 0.6, 0.4, 1], [X * 0.6, 0.4, 1]];
  const palS = tall ? 0.95 : 1.4;
  const palX = tall ? 0.75 : 1.15;
  const palZ = Z - (tall ? 0.6 : 0.3);
  const box = { w: tall ? 2.4 : 3.6, h: 2.2 };
  return (
    <>
      <Lights tier={tier} sun={[-4, 10, 6]} box={9} intensity={2.5} />
      <View target={[0, 0.5, tall ? -0.2 : 0.1]} dir={[0, tall ? 0.85 : 0.72, 1]} w={tall ? 5 : 8.8} h={tall ? 7.2 : 6.5} spots={{ melon: { at: [-X, 0, T.wl.z + 1], ...box }, flowers: { at: [X, 0, T.wr.z + 1], ...box } }} />
      <Ground />
      {[T.l, T.r].map((t, i) => (
        <group key={i}>
          <mesh geometry={t.left} material={rail} />
          <mesh geometry={t.right} material={rail} />
          <Sleepers items={t.sleepers} />
        </group>
      ))}
      <mesh geometry={kit.geo("train-beach", () => beachGeo(kit.seg))} material={clay} position={[-X - (tall ? 0.3 : 1.2), 0, Z - 1.4]} scale={tall ? 0.9 : 1.25} receiveShadow />
      <mesh geometry={kit.geo("train-bigtree", bigTreeGeo)} material={clay} position={[X + (tall ? 0.35 : 1.3), 0, Z - 1.9]} scale={tall ? 1.9 : 2.5} castShadow />
      <Pal kind="turtle" at={[-X - palX, 0.1, palZ]} ry={0.4} s={palS} />
      <Pal kind="bird" at={[X + palX, 0.05, palZ]} ry={-0.4} s={palS} />
      <group position={[T.wl.x, 0.06, T.wl.z]} rotation-y={T.wl.yaw} scale={tall ? 1.05 : 1.3}>
        <Wagon cargo="melon" />
      </group>
      <group position={[T.wr.x, 0.06, T.wr.z]} rotation-y={T.wr.yaw} scale={tall ? 1.05 : 1.3}>
        <Wagon cargo="flowers" />
      </group>
      <group position={[T.lo.x, 0.06, T.lo.z]} rotation-y={T.lo.yaw} scale={tall ? 1 : 1.15}>
        <Locomotive>
          <group position={[0, 0.27, 0.45]} scale={0.42} rotation-y={0.35}>
            <Bunny drive={driver} outfit={outfit} species={species} />
          </group>
        </Locomotive>
      </group>
      <Many
        id="tree"
        make={S.tree}
        items={[
          { x: 0, z: -5, s: 1.4 },
          { x: -1.6, z: -6.4, s: 1.6, ry: 1 },
          { x: 2, z: -6.6, s: 1.5, ry: 2 },
          { x: -7, z: -4, s: 1.5 },
          { x: 7.2, z: 0.6, s: 1.4 },
          { x: -6.6, z: 2.4, s: 1.3 },
          { x: 8.4, z: -5, s: 1.5 },
        ]}
      />
      <Flowers pink={spread(5, 22, -8, 8, -4, 4, 1, 1.5, clear)} white={spread(9, 18, -8, 8, -4, 4, 1, 1.4, clear)} />
      <Many
        id="bush"
        make={S.bush}
        items={[
          { x: 0, z: -1.2, s: 1.1 },
          { x: 0.8, z: -1.6, s: 0.8, ry: 2 },
        ]}
      />
    </>
  );
}

/** Where the friends of this plan sit: the first is the front left, the last the front right (a plan may have fewer than five). */
const POND_WIDE: Record<number, XZ[]> = {
  1: [[0, -1]],
  2: [[-1.8, -0.8], [1.8, -0.8]],
  3: [[-2.6, -0.4], [0, -1.6], [2.6, -0.4]],
  4: [[-3, -0.3], [-1.2, -2.5], [1.2, -2.5], [3, -0.3]],
  5: [[-3, -0.3], [-1.65, -2.7], [0, -1], [1.65, -2.7], [3, -0.3]],
};
const POND_TALL: Record<number, XZ[]> = {
  1: [[0, -1.35]],
  2: [[-1.15, -1.35], [1.15, -1.35]],
  3: [[-1.15, -2.9], [1.15, -2.9], [0, -0.6]],
  4: [[-1.15, -3], [1.15, -3], [-1.2, -0.2], [1.2, -0.2]],
  5: [[-1.15, -3.2], [1.15, -3.2], [0, -1.35], [-1.25, 0.35], [1.25, 0.35]],
};

function FrogPick() {
  const kit = useKit();
  const { tall, tier, options } = usePick();
  const frog = useRef<FrogPose>({ reduced: true, crouch: false, airborne: false, land: 0 });
  const ids = options.split(",").filter(Boolean) as FriendKind[];
  const spots = (tall ? POND_TALL : POND_WIDE)[Math.min(5, Math.max(1, ids.length))];
  const at = ids.slice(0, 5).map((id, i) => ({ id, x: spots[i][0], z: spots[i][1] }));
  const s = tall ? 1.05 : 1.4;
  const home = tall ? 2.4 : 2.6;
  const low = (items: Item[], y: number) => items.map((p) => ({ ...p, y }));
  return (
    <>
      <fog attach="fog" args={["#d9efe4", 20, 48]} />
      <Lights tier={tier} sun={[-3, 9, 5]} box={9} />
      <View
        target={[0, 0.3, tall ? -0.6 : -0.3]}
        dir={[0, tall ? 0.85 : 0.66, 1]}
        w={tall ? 4.8 : 9}
        h={tall ? 6.8 : 6.6}
        spots={Object.fromEntries(at.map(({ id, x, z }) => [id, { at: [x, 0.02, z + 0.72 * s] as V3, w: 1.1 * s, h: 1.5 * s }]))}
      />
      <Ground color={C.water} />
      <Many
        id="pick-pad"
        make={() => S.lilyPad(0.55)}
        cast={false}
        items={low(
          [
            ...at.filter((a) => a.id !== "fish").map(({ x, z }, i) => ({ x, z, s: 1.75 * s, ry: i * 1.3 })),
            { x: 0, z: home, s: 1.9 * s, ry: 1 },
            ...spread(4, 12, -8, 8, -8, 4, 0.5, 1, [...at.map(({ x, z }): V3 => [x, z, 1.9]), [0, 2.1, 2]]),
          ],
          0.02,
        )}
      />
      <Many id="lotus" make={S.lotus} items={low(spread(14, 7, -7, 7, -7, 3.5, 1, 1.4, [...at.map(({ x, z }): V3 => [x, z, 1.6]), [0, 2.1, 1.7]]), 0.05)} />
      <Many id="reeds" make={S.reeds} items={[...spread(21, 9, -9, -5.2, -7, 3.5, 1.1, 1.6), ...spread(22, 9, 5.2, 9, -7, 3.5, 1.1, 1.6)]} />
      <mesh geometry={kit.sphere()} material={kit.clay(C.grass)} position={[0, -0.6, -11]} scale={[17, 1.3, 4]} receiveShadow />
      <Many id="tree" make={S.tree} items={[-9, -6, -3, 0.5, 4, 7, 10].map((x, i) => ({ x, y: 0.5, z: -10.5 - (i % 2), s: 1.5 + (i % 3) * 0.25, ry: i }))} />
      {at.map(({ id, x, z }) => (
        <Pal key={id} kind={id} at={[x, id === "fish" ? 0 : 0.06, z]} ry={x > 0 ? -0.2 : x < 0 ? 0.2 : 0} s={s} />
      ))}
      <group position={[0, 0.06, home]} rotation-y={Math.PI}>
        <Frog pose={frog} />
      </group>
    </>
  );
}

function PickGate({ index, opened }: { index: number; opened: boolean }) {
  const look = useMemo(() => lookOf(DOORS[index]), [index]);
  // a door opened before shows all its lights on
  const drive = useRef<GateDrive>({ progress: opened ? 1 : 0, live: 0, open: false, reduced: true });
  return <Gate drive={drive} look={look} />;
}

function GatePick() {
  const { tall, tier, opened = "" } = usePick();
  const W = tall ? 3 : 3.5;
  const seen = opened.split(",");
  return (
    <>
      <fog attach="fog" args={["#e2f2ea", tall ? 48 : 34, tall ? 100 : 80]} />
      <Lights tier={tier} sun={[-3, 9, 7]} box={9} intensity={2.5} />
      <View
        target={[0, tall ? 1.7 : 1.75, 0.6]}
        dir={[0, 0.24, 1]}
        w={tall ? 8.7 : 10.8}
        h={6.6}
        spots={Object.fromEntries(DOORS.map((d, i) => [d.id, { at: [(i - 1) * W, 0, 0.75] as V3, w: 2.9, h: 3.9 }]))}
      />
      <Ground />
      <Hills z={-11} y={0.2} />
      {DOORS.map((d, i) => (
        <group key={d.id} position={[(i - 1) * W, 0, 0]}>
          <PickGate index={i} opened={seen.includes(d.id)} />
        </group>
      ))}
      <Many
        id="bush"
        make={S.bush}
        items={[
          ...[-1.5, -0.5, 0.5, 1.5].flatMap((k) => [
            { x: k * W, z: 0, s: 1.5, ry: k },
            { x: k * W + (k > 1 ? 1 : k < -1 ? -1 : 0.1), z: -0.7, s: 2, ry: 2 },
          ]),
          ...[-10, -8.4, -6.9, 6.9, 8.4, 10].map((x, i) => ({ x, z: -0.2, s: 2, ry: i })),
        ]}
      />
      <Many id="tree" make={S.tree} items={[-9, -7, -5, -3.2, -1.7, 0.2, 1.8, 3.5, 5.4, 7.4, 9.4].map((x, i) => ({ x, z: -2.6 - (i % 2) * 1.4, s: 1.9 + (i % 3) * 0.35, ry: i }))} />
      {[-1, 0, 1].map((i) => (
        <Way key={i} id={`gate${i}`} w={1.3} pts={[[i * W, 0.3], [i * W * 0.9, 1.6], [i * W * 0.35, 3.4], [0, 5.5], [0, 18]]} />
      ))}
      <Many id="flower-pink" make={() => S.flower(C.pink)} cast={false} items={[...spread(5, 8, -6.5, -4.6, 0.6, 4, 1, 1.5), ...spread(8, 6, -2.6, -1, 0.7, 1.7, 1, 1.4), ...spread(6, 8, 4.6, 7, 0.6, 4, 1, 1.5)]} />
      <Clouds
        items={[
          [-9, 7, -9, 1.5],
          [0, 8, -10, 1.5],
          [9, 7, -9, 1.6],
        ]}
      />
      <Hero at={[0, 0, tall ? 11.6 : 7.7]} ry={tall ? 0.2 : -0.2} s={tall ? 1.3 : 0.95} />
    </>
  );
}

function KickPick() {
  const { tall, tier } = usePick();
  const crowd = useRef<CrowdDrive>({ cheer: 0, excite: 0, party: false, reduced: true });
  const net = useRef<NetDrive>({ push: 0, x: 0, y: 0 });
  const s = tall ? 1.15 : 1.35;
  const at: [FriendKind, number, number][] = tall
    ? [["turtle", -1.15, 1.1], ["crab", 1.15, 1.1], ["dog", -1.15, 3.9], ["bird", 1.15, 3.9]]
    : [["turtle", -3.3, 1.6], ["crab", -1.1, 1.6], ["dog", 1.1, 1.6], ["bird", 3.3, 1.6]];
  return (
    <>
      <fog attach="fog" args={["#e4f3e6", 30, 70]} />
      <Lights tier={tier} sun={[-4, 10, 8]} box={9} />
      <View
        target={[0, tall ? 0.9 : 1.35, tall ? 1.7 : 0.6]}
        dir={[0, tall ? 0.7 : 0.42, 1]}
        w={tall ? 4.7 : 9.6}
        h={6.6}
        spots={Object.fromEntries(at.map(([k, x, z]) => [k, { at: [x, 0, z + 0.72 * s] as V3, w: 1.4 * s, h: 1.5 * s }]))}
      />
      <Pitch spot={3.4} />
      <Stands color="#ffe28a" deep="#d9a520" crowd={crowd} dense={tier !== "low"} />
      <Goal net={net} color="#ffe28a" deep="#d9a520" shadows={tier !== "low"} />
      <Hills z={-20} />
      <Many id="tree" make={S.tree} items={[-11, -8, -5, -2, 1.5, 5, 8, 11].map((x, i) => ({ x, z: -9 - (i % 2), s: 2.4 + (i % 3) * 0.3, ry: i }))} />
      <Clouds
        items={[
          [-8, 9, -18, 1.8],
          [2, 10, -19, 1.9],
          [10, 9, -18, 1.7],
        ]}
      />
      {at.map(([k, x, z]) => (
        <Pal key={k} kind={k} at={[x, 0, z]} ry={-x * 0.08} s={s} />
      ))}
      {tall ? null : (
        <>
          <Hero at={[0, 0, 5.3]} ry={0.2} s={0.95} />
          <group position={[0.95, 0.2, 5.4]} scale={1.15}>
            <SoccerBall />
          </group>
          <BlobShadow at={[0.95, 0, 5.42]} size={[0.5, 0.45]} />
        </>
      )}
    </>
  );
}

const SCENES = { bakery: BakeryPick, plane: PlanePick, balloon: BalloonPick, runner: RunnerPick, train: TrainPick, frog: FrogPick, gate: GatePick, kick: KickPick };

/** The page before a game: its whole world with the real things to choose from (approved in Claude Design, 30 ธ.ค. 2569). */
export function PickWorld(spec: PickSpec) {
  const tall = useFrameAspect() < 1;
  const Scene = SCENES[spec.game];
  const ctx = useMemo(() => ({ ...spec, species: spec.species as AvatarSpecies | undefined, tall }), [spec, tall]);
  return (
    <PickCtx value={ctx}>
      <group dispose={null}>
        <Scene />
      </group>
    </PickCtx>
  );
}
