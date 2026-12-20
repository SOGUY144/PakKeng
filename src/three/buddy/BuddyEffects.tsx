import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Tier } from "../gfx";
import { useKit } from "../kitContext";
import { C } from "../palette";
import { sparkle } from "../shapes";
import type { BuddyController } from "./buddyController";
import { burstSlot, FX_COUNT, FX_POOL, mistSlot, newSlot, puffSlot, ringSlot, sparkSlot, starSlot, type Slot } from "./buddyFx";
import { BUDDY_YAW, type BuddyLook } from "./buddyLook";

/**
 * ลมและเสียงของ “เพื่อนพูดเก่ง” (ใช้ค่าจาก buddyDrive เท่านั้น):
 * - ลมออกปาก = ก้อนลมสีฟ้า (oral) ไหลออกจากปาก · ลมพุ่งตอนเปิดปาก ป/บ · ประกายดาวเล็ก ๆ เมื่อลมออกปากล้วน ๆ
 * - เสียงขึ้นจมูก = คลื่นเสียงโค้งสีส้ม (nasal) ขยายออกจากจมูก
 * - ลมรั่วออกจมูก = ควันลมฟุ้งสีพีช ลอยขึ้นจากรูจมูก (แยกจากคลื่นเสียง)
 * - ฉลองสำเร็จ = ประกายทองรอบหัว ≤ 1.1 วินาที
 * อนุภาคทั้งหมดอยู่ใน InstancedMesh ขนาดคงที่ (FX_POOL) ตำแหน่งมาจากฟังก์ชันล้วนใน buddyFx — ไม่สร้างวัตถุใหม่ระหว่างเล่น
 * ระดับ low ใช้จำนวนน้อยลง (FX_COUNT) · ลดการเคลื่อนไหว: เครื่องหมายนิ่ง ไม่มีลมพุ่ง ไม่มีประกายระเบิด
 */
const MIST = "#f6a274";
const RING_ARC = 0.75;
const PUFF_POOL = FX_POOL.puffs + FX_POOL.bursts;

function hideAll(m: THREE.InstancedMesh | null, n: number, d: THREE.Object3D) {
  if (!m) return;
  d.position.set(0, 0, 0);
  d.rotation.set(0, 0, 0);
  d.scale.setScalar(0);
  d.updateMatrix();
  for (let i = 0; i < n; i++) m.setMatrixAt(i, d.matrix);
  m.instanceMatrix.needsUpdate = true;
  m.visible = false;
}

/** Writes one slot into an instanced mesh; returns whether it is visible. */
function put(m: THREE.InstancedMesh, i: number, s: Slot, d: THREE.Object3D, spin = 0, stretch = 1): boolean {
  if (s.on) {
    d.position.set(s.x, s.y, s.z);
    d.rotation.set(0, spin, 0);
    d.scale.set(s.s * (stretch === 1 ? 1 : 0.7), s.s * stretch, s.s * (stretch === 1 ? 1 : 0.7));
  } else {
    d.scale.setScalar(0);
  }
  d.updateMatrix();
  m.setMatrixAt(i, d.matrix);
  return s.on;
}

export function BuddyEffects({ ctl, look, tier }: { ctl: BuddyController; look: BuddyLook; tier: Tier }) {
  const kit = useKit();
  const counts = FX_COUNT[tier];
  const puffs = useRef<THREE.InstancedMesh>(null);
  const stars = useRef<THREE.InstancedMesh>(null);
  const mist = useRef<THREE.InstancedMesh>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const ringMats = useMemo(
    () =>
      Array.from({ length: FX_POOL.rings }, () =>
        kit.own(new THREE.MeshBasicMaterial({ color: C.nasal, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })),
      ),
    [kit],
  );
  const scratch = useRef({ d: new THREE.Object3D(), slot: newSlot() });

  useLayoutEffect(() => {
    const { d } = scratch.current;
    hideAll(puffs.current, PUFF_POOL, d);
    hideAll(stars.current, FX_POOL.stars, d);
    hideAll(mist.current, FX_POOL.mist, d);
    hideAll(sparks.current, FX_POOL.sparks, d);
  }, []);

  useFrame(() => {
    const { d, slot } = scratch.current;
    const o = ctl.out;
    const t = ctl.fxTime;
    const st = o.staticFx;

    const pm = puffs.current;
    if (pm) {
      let any = false;
      for (let i = 0; i < FX_POOL.puffs; i++) {
        if (i < counts.puffs) puffSlot(i, counts.puffs, t, o.oralPuff, st, slot);
        else slot.on = false;
        any = put(pm, i, slot, d) || any;
      }
      for (let j = 0; j < FX_POOL.bursts; j++) any = put(pm, FX_POOL.puffs + j, burstSlot(j, o.burst, slot), d) || any;
      pm.instanceMatrix.needsUpdate = true;
      pm.visible = any;
    }

    const sm = stars.current;
    if (sm) {
      let any = false;
      for (let i = 0; i < FX_POOL.stars; i++) {
        if (i < counts.stars) starSlot(i, counts.stars, t, o.cleanOral * o.oralPuff, st, slot);
        else slot.on = false;
        any = put(sm, i, slot, d, st ? 0.6 : t * 4 + i, 1.4) || any;
      }
      sm.instanceMatrix.needsUpdate = true;
      sm.visible = any;
    }

    const mm = mist.current;
    if (mm) {
      let any = false;
      for (let i = 0; i < FX_POOL.mist; i++) {
        if (i < counts.mist) mistSlot(i, counts.mist, t, o.nasalMist, st, slot);
        else slot.on = false;
        any = put(mm, i, slot, d) || any;
      }
      mm.instanceMatrix.needsUpdate = true;
      mm.visible = any;
    }

    for (let i = 0; i < FX_POOL.rings; i++) {
      const r = rings.current[i];
      if (!r) continue;
      ringSlot(i, FX_POOL.rings, t, o.nasalRings, st, slot);
      r.visible = slot.on && slot.a > 0.01;
      r.scale.setScalar(slot.s || 1);
      (r.material as THREE.MeshBasicMaterial).opacity = Math.min(1, slot.a * 1.15);
    }

    const km = sparks.current;
    if (km) {
      let any = false;
      for (let i = 0; i < FX_POOL.sparks; i++) {
        if (i < counts.sparks) sparkSlot(i, counts.sparks, o.celebrate, o.celebrating, st, slot);
        else slot.on = false;
        any = put(km, i, slot, d, st ? 0.4 : o.celebrate * 9 + i, 1.5) || any;
      }
      km.instanceMatrix.needsUpdate = true;
      km.visible = any;
    }
  });

  const face: [number, number, number] = [0, -BUDDY_YAW, 0];
  const fx = look.fx;
  return (
    <>
      {/* mouth air: +X of this group points along the stream, in a plane facing the camera */}
      <group position={fx.mouthAt} rotation={face}>
        <group rotation={[0, 0, fx.mouthDir]} scale={fx.scale}>
          <instancedMesh ref={puffs} args={[kit.sphere(), kit.basic(C.oralLight, 0.62), PUFF_POOL]} frustumCulled={false} renderOrder={3} />
          <instancedMesh ref={stars} args={[kit.geo("sparkle", sparkle), kit.basic(C.butter), FX_POOL.stars]} frustumCulled={false} renderOrder={4} />
        </group>
      </group>
      <group position={look.noseAt} rotation={face}>
        {/* nasal resonance: sound-wave arcs ")))" from the nose, centred on ringDir */}
        <group rotation={[0, 0, fx.ringDir - RING_ARC / 2]} scale={fx.scale}>
          {ringMats.map((mat, i) => (
            <mesh
              key={i}
              ref={(el) => {
                rings.current[i] = el;
              }}
              geometry={kit.torus(1, 0.07, RING_ARC)}
              material={mat}
              visible={false}
              renderOrder={4}
            />
          ))}
        </group>
      </group>
      {/* nasal air leak: smoke puffs out of the nostril points, drifting up once clear of the face */}
      <group position={look.nostrils.at} rotation={face}>
        <group rotation={[0, 0, fx.mistDir]} scale={fx.scale}>
          <instancedMesh ref={mist} args={[kit.sphere(), kit.basic(MIST, 0.78), FX_POOL.mist]} frustumCulled={false} renderOrder={3} />
        </group>
      </group>
      <group position={look.head} rotation={face} scale={fx.scale}>
        <instancedMesh ref={sparks} args={[kit.geo("sparkle", sparkle), kit.basic(C.gold), FX_POOL.sparks]} frustumCulled={false} renderOrder={4} />
      </group>
    </>
  );
}
