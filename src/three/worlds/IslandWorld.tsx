import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { frameDt } from "../anim";
import { path, slab } from "../islandGround";
import { ISLAND_VIEW, PET_SPOTS, SPOT } from "../islandLayout";
import { useKit } from "../kitContext";
import { Bunny } from "../models/Bunny";
import { bunnyDrive } from "../models/drives";
import { Egg, Nest, type EggKind } from "../models/Egg";
import { Bee, Fence, GARDEN_SOIL_Y, GardenPlot, Plant, Scarecrow, WateringCan, type PlantKind } from "../models/Garden";
import { Pet, type PetKind } from "../models/Pets";
import { eggDrive, petDrive, plantDrive, wateringDrive } from "../models/petDrives";
import { C } from "../palette";
import { BlobShadow, Burst, Field, Lights, type BurstFire, type Placement } from "../parts";
import * as S from "../shapes";
import type { IslandSpec } from "../spec";

/** The garden (fence, beds, can) is modelled at pot size and drawn larger as one group, so a phone can read it. */
const GARDEN_SCALE = 1.25;
const BED_X = [-1.2, 0, 1.2];
const PATHS: [number, number][][] = [
  [[-2.7, -1.1], [-2.2, 0.3], [-1.1, 1.2], [0, 2]],
  [[2.25, -0.2], [1.5, 1], [0, 2]],
  [[-2.6, 2.2], [-1.4, 2.3], [0, 2]],
];
const PLANT_SCALE = 2;
/** Colour of each bed's little name stake (same family as the fruit), so even a fresh seed shows what was planted. */
const STAKE: Record<PlantKind, string> = { carrot: "#ff9a3c", sunflower: "#ffcf3a", strawberry: "#ff5d73", starfruit: "#b39cf0" };

/** Fixed decoration around the island edge (same every visit). */
const DECOR: Record<"trees" | "flowersPink" | "flowersWhite" | "bushes", Placement[]> = {
  trees: [
    { x: -4.4, z: -1.2, s: 0.85, ry: 0.4 },
    { x: 4, z: -2.9, s: 0.85, ry: 1.2 },
    { x: -0.7, z: -3.9, s: 0.95, ry: 2.1 },
    { x: 4.4, z: 2, s: 0.75, ry: 0.9 },
    { x: -3.9, z: -3, s: 0.7, ry: 2.8 },
  ],
  flowersPink: [
    { x: -1, z: -1.4, s: 1 },
    { x: -0.7, z: 4.1, s: 1 },
    { x: -4.4, z: 0.2, s: 1 },
  ],
  flowersWhite: [
    { x: 3.6, z: 2.9, s: 1 },
    { x: 2.1, z: 3.9, s: 1 },
    { x: 3.3, z: 1.1, s: 1 },
  ],
  bushes: [
    { x: -4.5, z: 2.9, s: 0.7 },
    { x: 1.2, z: -4.1, s: 0.75 },
    { x: 2.8, z: 3.9, s: 0.65 },
  ],
};

function parseEgg(s: string): { kind: EggKind; crack: 0 | 1 | 2 | 3; ready: boolean } | null {
  if (!s) return null;
  const [kind, crack, ready] = s.split(":");
  return { kind: kind as EggKind, crack: Math.max(0, Math.min(3, Number(crack) || 0)) as 0 | 1 | 2 | 3, ready: ready === "1" };
}

function parseBeds(s: string): ({ kind: PlantKind; stage: 0 | 1 | 2 | 3 } | null)[] {
  return s.split(",").map((b) => {
    if (!b) return null;
    const [kind, stage] = b.split(":");
    return { kind: kind as PlantKind, stage: Math.max(0, Math.min(3, Number(stage) || 0)) as 0 | 1 | 2 | 3 };
  });
}

/** Looks at the whole island, from the same place at any stage size: the page puts the parts' names by these numbers. */
function IslandCamera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  useLayoutEffect(() => {
    const { target, dir, width, fov } = ISLAND_VIEW;
    const d = width / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (size.width / Math.max(1, size.height)));
    camera.fov = fov;
    camera.near = 10;
    camera.position.set(...dir).normalize().multiplyScalar(d).add(new THREE.Vector3(...target));
    camera.lookAt(...target);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

/** One bed: the plot, its plant (a happy wiggle when it was just watered), and the pick animation (it lifts out, spins, shrinks). */
function Bed({
  x,
  index,
  bed,
  pickSeq,
  pickBed,
  water,
  reduced,
}: {
  x: number;
  index: number;
  bed: { kind: PlantKind; stage: 0 | 1 | 2 | 3 } | null;
  pickSeq: number;
  pickBed: number;
  water: number;
  reduced: boolean;
}) {
  const kit = useKit();
  const stakeGeo = kit.geo("island-bed-stake", () => new THREE.CylinderGeometry(0.02, 0.026, 0.42, 8));
  const signGeo = kit.geo("island-bed-sign", () => new THREE.BoxGeometry(0.2, 0.14, 0.03));
  const lift = useRef<THREE.Group>(null);
  const plant = useRef(plantDrive({ reduced }));
  // t ≥ 0: lifting out · gone: picked and lifted, stays hidden until the bed holds a new plant
  const st = useRef({ seen: pickSeq, t: -1, gone: false, plant: bed ? bed.kind : "", water });
  useFrame((_, dtRaw) => {
    const dt = frameDt(dtRaw);
    const s = st.current;
    plant.current.reduced = reduced;
    if (water !== s.water) {
      s.water = water;
      plant.current.wiggle += 1;
    }
    // only a new pick of THIS bed lifts it (another bed's pick must not replay it)
    if (pickSeq !== s.seen) {
      s.seen = pickSeq;
      if (pickBed === index && bed) s.t = 0;
    }
    const kind = bed ? bed.kind : "";
    if (kind !== s.plant) {
      s.plant = kind;
      s.gone = false;
    }
    const g = lift.current;
    if (!g) return;
    if (s.t >= 0) {
      s.t += dt / (reduced ? 0.45 : 1);
      const k = Math.min(1, s.t);
      g.position.y = ((reduced ? 0.2 : 0.9) / PLANT_SCALE) * k; // world units, inside the scaled plant group
      g.rotation.y = reduced ? 0 : k * Math.PI * 2;
      g.scale.setScalar(Math.max(0.001, 1 - k * k));
      if (k >= 1) {
        s.t = -1;
        s.gone = true;
      }
    } else if (s.gone) {
      g.scale.setScalar(0.001);
    } else {
      g.position.y = 0;
      g.rotation.y = 0;
      g.scale.setScalar(1);
    }
  });
  return (
    <group position={[x, 0, 0]}>
      <GardenPlot />
      {bed ? (
        <>
          <group position={[-0.43, 0, -0.24]} rotation-y={0.25}>
            <mesh geometry={stakeGeo} material={kit.clay(C.wood)} position={[0, 0.27, 0]} />
            <mesh geometry={signGeo} material={kit.clay(STAKE[bed.kind])} position={[0, 0.44, 0.03]} />
          </group>
          <group position={[0, GARDEN_SOIL_Y, 0]} scale={PLANT_SCALE}>
            <group ref={lift}>
              <Plant kind={bed.kind} stage={bed.stage} drive={plant} />
            </group>
          </group>
        </>
      ) : null}
    </group>
  );
}

/**
 * เกาะของฉัน 3D: ตัวละครที่เด็กเลือก (ชนิด + ชุด) สัตว์ที่พาไปด้วย ไข่ในรัง และแปลงผักสามแปลง
 * - ทุกอย่างมาจากข้อมูลรางวัล (src/data/rewards.ts) ผ่าน props: ไข่แตกตามความคืบหน้า ต้นไม้โตตามระยะ ชุดตามที่ใส่
 * - เหตุการณ์ (ฟัก / เก็บ / เปลี่ยนชุด) เล่นครั้งเดียวต่อ seq — ฉากไม่นับหรือให้รางวัลเอง
 * - เห็นทั้งเกาะตลอด กล้องไม่ขยับ ป้ายชื่อบนหน้าเว็บจึงอยู่ตรงของเสมอ · พื้นหลังโปร่งใส เห็นฟ้าลายจุดของหน้า
 */
export function IslandWorld(spec: IslandSpec) {
  const { tier, reduced, species, outfit, buddy, pets, egg, beds, hatchSeq, pickSeq, pickBed, cheerSeq } = spec;
  const kit = useKit();
  const geo = useMemo(
    () => ({
      tree: kit.geo("tree", S.tree),
      bush: kit.geo("bush", S.bush),
      flowerPink: kit.geo("flower-pink", () => S.flower(C.pink)),
      flowerWhite: kit.geo("flower-white", () => S.flower(C.white)),
      shallow: kit.geo("my-isle-shallow", () => slab(6.55, 6.05, 0.01, 0)),
      foam: kit.geo("my-isle-foam", () => slab(6.02, 5.56, 0.01, 0)),
      sand: kit.geo("my-isle-sand", () => slab(5.5, 5.1, 0.5, 0.2)),
      top: kit.geo("my-isle-grass", () => slab(5.18, 4.78, 0.3, 0.16)),
      paths: PATHS.map((p, i) => [kit.geo(`my-isle-edge-${i}`, () => path(p, 0.74)), kit.geo(`my-isle-path-${i}`, () => path(p, 0.58))]),
      cap: [kit.geo("my-isle-cap-edge", () => new THREE.CircleGeometry(0.37, 28)), kit.geo("my-isle-cap", () => new THREE.CircleGeometry(0.29, 28))],
      house: kit.geo("island-house", () => new THREE.BoxGeometry(1.5, 1.1, 1.2)),
      roof: kit.geo("island-roof", () => new THREE.ConeGeometry(1.25, 0.8, 4)),
      door: kit.geo("island-door", () => new THREE.BoxGeometry(0.36, 0.6, 0.05)),
      pane: kit.geo("island-pane", () => new THREE.BoxGeometry(0.32, 0.3, 0.05)),
    }),
    [kit],
  );
  const low = tier === "low";
  const shadows = !low;
  const others = (pets ? pets.split(",") : []).filter(Boolean).slice(0, PET_SPOTS.length) as PetKind[];
  const eggState = parseEgg(egg);
  const bedList = parseBeds(beds);

  const avatar = useRef(bunnyDrive({ reduced }));
  const buddyDrive = useRef(petDrive({ reduced }));
  const otherDrives = useRef(PET_SPOTS.map(() => petDrive({ reduced })));
  const eggD = useRef(eggDrive({ reduced }));
  const can = useRef(wateringDrive({ reduced }));
  // a bed that grew since the last props: the can pours and that plant wiggles (the plant itself pops to its new stage)
  const [water, setWater] = useState<number[]>(() => BED_X.map(() => 0));
  const prevStages = useRef<number[] | null>(null);
  useEffect(() => {
    const now = bedList.map((b) => (b ? b.stage : -1));
    const prev = prevStages.current;
    prevStages.current = now;
    if (!prev) return;
    const grew = now.map((st, i) => st > (prev[i] ?? -1) && (prev[i] ?? -1) >= 0);
    if (grew.some(Boolean)) {
      can.current.pour += 1;
      setWater((w) => w.map((n, i) => (grew[i] ? n + 1 : n)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beds]);
  const fire = useRef<BurstFire>({ seq: 0, x: 0, y: 0, z: 0 });
  const seen = useRef({ hatch: hatchSeq, pick: pickSeq, cheer: cheerSeq });
  useFrame(() => {
    const s = seen.current;
    const a = avatar.current;
    a.reduced = reduced;
    a.pose = "stand";
    if (cheerSeq !== s.cheer) {
      s.cheer = cheerSeq;
      a.cheer += 1;
    }
    if (hatchSeq !== s.hatch) {
      s.hatch = hatchSeq;
      eggD.current.hatch += 1;
      a.cheer += 1;
      buddyDrive.current.cheer += 1;
      fire.current = { seq: fire.current.seq + 1, x: SPOT.nest[0], y: 1.2, z: SPOT.nest[2] };
    }
    if (pickSeq !== s.pick) {
      s.pick = pickSeq;
      a.cheer += 1;
      const x = SPOT.garden[0] + BED_X[Math.max(0, Math.min(BED_X.length - 1, pickBed))] * GARDEN_SCALE;
      fire.current = { seq: fire.current.seq + 1, x, y: 1.1, z: SPOT.garden[2] };
    }
    eggD.current.reduced = reduced;
    can.current.reduced = reduced;
    eggD.current.wobble = eggState ? (eggState.ready ? 1 : eggState.crack * 0.18) : 0;
    // no egg on the island: the next egg must mount closed (a hatch count above 0 at mount shows it open)
    if (!eggState) eggD.current.hatch = 0;
    buddyDrive.current.reduced = reduced;
    for (const d of otherDrives.current) d.reduced = reduced;
  });

  return (
    <>
      <Lights tier={tier} sun={[-6, 13, 7]} box={8} intensity={2} hemi={1.75} />
      <IslandCamera />

      {/* water, foam, sand, grass and the paths: the island of Home, one child's size */}
      <mesh geometry={geo.shallow} material={kit.basic("#b5ebee")} position={[0, -1, 0]} />
      <mesh geometry={geo.foam} material={kit.basic("#e4faf7")} position={[0, -0.97, 0]} />
      <mesh geometry={geo.sand} material={kit.clay("#f8e6bd")} position={[0, -0.42, 0]} />
      <mesh geometry={geo.top} material={kit.clay("#b4dd86")} position={[0, -0.16, 0]} receiveShadow={shadows} />
      {[0, 1].map((k) => (
        <group key={k} position={[0, 0.008 + k * 0.012, 0]}>
          {geo.paths.map((p, i) => (
            <mesh key={i} geometry={p[k]} material={kit.clay(k ? C.path : "#e9cf98")} receiveShadow={shadows} />
          ))}
          <mesh geometry={geo.cap[k]} material={kit.clay(k ? C.path : "#e9cf98")} position={[2.25, 0.002, -0.2]} rotation-x={-Math.PI / 2} />
        </group>
      ))}

      {/* house at the back left */}
      <group position={SPOT.house} rotation-y={0.3} scale={1.35}>
        <mesh geometry={geo.house} material={kit.clay("#fff3e0")} position={[0, 0.55, 0]} castShadow={shadows} />
        <mesh geometry={geo.roof} material={kit.clay(C.pink)} position={[0, 1.5, 0]} rotation-y={Math.PI / 4} castShadow={shadows} />
        <mesh geometry={geo.door} material={kit.clay("#c98b4c")} position={[-0.25, 0.3, 0.62]} />
        <mesh geometry={geo.pane} material={kit.clay("#bfe6f2")} position={[0.36, 0.62, 0.62]} />
      </group>

      {/* trees, bushes and flowers around the edge */}
      <Field geometry={geo.tree} items={low ? DECOR.trees.slice(0, 2) : DECOR.trees} castShadow={shadows} />
      {!low ? <Field geometry={geo.flowerPink} items={DECOR.flowersPink} /> : null}
      {!low ? <Field geometry={geo.flowerWhite} items={DECOR.flowersWhite} /> : null}
      <Field geometry={geo.bush} items={low ? DECOR.bushes.slice(0, 1) : DECOR.bushes} />

      {/* the child's character and the pet that comes along */}
      <group position={SPOT.me} scale={1.75}>
        <Bunny drive={avatar} outfit={outfit} species={species as never} />
        <BlobShadow size={[0.9, 0.7]} />
      </group>
      {buddy ? (
        <group position={SPOT.buddy} rotation-y={-0.3} scale={2.1}>
          <Pet kind={buddy as PetKind} drive={buddyDrive} />
          <BlobShadow size={[0.6, 0.5]} />
        </group>
      ) : null}
      {others.map((p, i) => (
        <group key={`${p}-${i}`} position={PET_SPOTS[i]} rotation-y={PET_SPOTS[i][0] > 0 ? -0.3 : 0.3} scale={1.7}>
          <Pet kind={p} drive={{ current: otherDrives.current[i] }} />
        </group>
      ))}

      {/* the egg being warmed */}
      {eggState ? (
        <group position={SPOT.nest} scale={2}>
          <Egg kind={eggState.kind} crack={eggState.crack} drive={eggD} />
        </group>
      ) : (
        <group position={SPOT.nest} scale={2}>
          <Nest />
        </group>
      )}

      {/* the garden: fence, scarecrow, three beds, a watering can and a bee */}
      <group position={SPOT.garden} scale={GARDEN_SCALE}>
        <group position={[0, 0, -0.75]}>
          <Fence />
        </group>
        {BED_X.map((x, i) => (
          <Bed key={i} x={x} index={i} bed={bedList[i] ?? null} pickSeq={pickSeq} pickBed={pickBed} water={water[i] ?? 0} reduced={reduced} />
        ))}
        <group position={[1.5, 0, 0.85]} rotation-y={Math.PI - 0.6}>
          <WateringCan drive={can} />
        </group>
        {!low ? (
          <>
            <group position={[-1.35, 0, -0.85]} rotation-y={0.2}>
              <Scarecrow reduced={reduced} />
            </group>
            <group position={[0.6, 1.1, 0]}>
              <Bee reduced={reduced} />
            </group>
          </>
        ) : null}
      </group>

      <Burst fire={fire} reduced={reduced} />
    </>
  );
}
