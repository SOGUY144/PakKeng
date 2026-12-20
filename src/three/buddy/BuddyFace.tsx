import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useKit } from "../kitContext";
import { C } from "../palette";
import type { BuddyController } from "./buddyController";
import type { BuddyLook } from "./buddyLook";

/**
 * ปากที่พูดได้ + จมูกของ “เพื่อนพูดเก่ง” (วางบนหน้าของโมเดลเดิมในกรอบของหัว ไม่แก้ไฟล์โมเดล)
 * - ปากอ้าตาม mouthOpen: ช่องปากสีม่วงพลัม ลิ้นชมพู ฟันกระต่าย ขอบปากชมพู
 * - ป บ ม: ริมฝีปากเม้มเป็นแท่งชมพู แก้มป่องขึ้น (ลมดันอยู่ในปาก)
 * - ดีใจ: ปากยิ้มกว้างทรงครึ่งวงกลม
 * - จมูกกระต่าย: หัวใจสีชมพูเล็ก ๆ (ไม่มีรูจมูกตอนปกติ) · มีลมรั่วออกจมูก → รูจมูกจุดเล็ก ๆ โผล่ให้เห็นว่าลมออกตรงนี้
 * - มีเสียง/ลมขึ้นจมูก → จมูกเรืองส้มจาง ๆ ตามระดับ · ลองใหม่ (ลมออกจมูก) → เรืองชัดขึ้น (ไม่ใช่สีแดง)
 * - หมา: เส้นยิ้มหมึกเดิมซ่อนเฉพาะตอนปากเราอ้า/เม้ม/ยิ้มกว้าง (ปากเราอยู่ตรงตำแหน่งเดียวกัน)
 */
const PLUM = "#5b2a48";
const LIP = "#f6a3bd";
const LIP_PRESS = "#ef8aad";
const TONGUE = "#ff8fb0";
const NOSTRIL = "#d0628a";
const ARC = Math.PI * 0.75;

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,176,110,0.95)");
  grd.addColorStop(0.45, "rgba(255,160,96,0.55)");
  grd.addColorStop(1, "rgba(255,160,96,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function BuddyFace({ ctl, look }: { ctl: BuddyController; look: BuddyLook }) {
  const kit = useKit();
  const m = look.mouth;
  const smile = useRef<THREE.Mesh>(null);
  const cavity = useRef<THREE.Mesh>(null);
  const rim = useRef<THREE.Mesh>(null);
  const tongue = useRef<THREE.Mesh>(null);
  const teeth = useRef<THREE.Group>(null);
  const grin = useRef<THREE.Group>(null);
  const press = useRef<THREE.Mesh>(null);
  const cheekL = useRef<THREE.Mesh>(null);
  const cheekR = useRef<THREE.Mesh>(null);
  const nostrils = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Sprite>(null);
  const glowMat = useMemo(
    () => kit.own(new THREE.SpriteMaterial({ map: kit.tex("buddy-glow", glowTexture), transparent: true, depthWrite: false, opacity: 0 })),
    [kit],
  );

  useFrame(() => {
    const o = ctl.out;
    const open = o.mouthOpen;
    const lips = o.lips;
    const happy = o.happy;
    const w = 0.062 * (1 - 0.38 * o.round);
    const h = 0.006 + 0.07 * open;
    const showOpen = open > 0.04 && happy < 0.5;
    const cy = -h * 0.75;
    if (cavity.current) {
      cavity.current.visible = showOpen;
      cavity.current.scale.set(w, h, 0.014);
      cavity.current.position.y = cy;
    }
    if (rim.current) {
      rim.current.visible = showOpen;
      rim.current.scale.set(w + 0.011, h + 0.009, 0.012);
      rim.current.position.y = cy;
    }
    if (tongue.current) {
      tongue.current.visible = showOpen && open > 0.18;
      tongue.current.scale.set(w * 0.6, h * 0.36, 0.01);
      tongue.current.position.y = cy - h * 0.55;
    }
    if (teeth.current) {
      teeth.current.visible = m.teeth && showOpen && open > 0.22;
      teeth.current.position.y = cy + h - 0.012;
    }
    if (grin.current) grin.current.visible = happy >= 0.5;
    if (smile.current) smile.current.visible = m.smile && !showOpen && happy < 0.5 && lips < 0.3;
    if (press.current) {
      press.current.visible = lips > 0.04;
      const k = 0.55 + 0.45 * lips;
      press.current.scale.set(k, k, k);
      press.current.position.z = 0.006 + 0.008 * lips;
    }
    // puffed cheeks while the lips hold the air in (ป บ ม)
    const puff = 1 + 0.55 * lips;
    for (const ch of [cheekL.current, cheekR.current]) {
      if (!ch) continue;
      ch.visible = lips > 0.05;
      ch.scale.set(look.cheek.size[0] * puff, look.cheek.size[1] * puff, look.cheek.size[2] * puff);
      ch.position.z = look.cheek.at[2] + 0.012 * lips;
    }
    // two tiny nostril points appear only while air leaks out of the nose (where the smoke comes from)
    const nz = nostrils.current;
    if (nz) {
      nz.visible = o.nasalMist > 0.04;
      nz.scale.setScalar(0.6 + 0.6 * o.nasalMist);
    }
    const g = glow.current;
    if (g) {
      const pulse = o.staticFx ? 0.5 : 0.5 + 0.5 * Math.sin(ctl.fxTime * 3);
      const level = Math.max(o.noseGlow, 0.5 * Math.max(o.nasalRings, o.nasalMist));
      g.visible = level > 0.01;
      g.material.opacity = level * (0.6 + 0.3 * pulse);
      g.scale.setScalar(0.17 * (1 + 0.12 * pulse));
    }
  });

  const n = look.nose;
  const ck = look.cheek;
  return (
    <>
      {n ? (
        // small heart-shaped bunny nose: two round lobes and a soft point
        <group position={n.at} scale={n.size}>
          <mesh geometry={kit.sphere()} material={kit.clay(n.color)} position={[-0.0115, 0.004, 0]} scale={[0.0165, 0.014, 0.012]} />
          <mesh geometry={kit.sphere()} material={kit.clay(n.color)} position={[0.0115, 0.004, 0]} scale={[0.0165, 0.014, 0.012]} />
          <mesh geometry={kit.sphere()} material={kit.clay(n.color)} position={[0, -0.003, 0.001]} scale={[0.016, 0.0125, 0.011]} />
          <mesh geometry={kit.sphere()} material={kit.clay(n.color)} position={[0, -0.011, 0]} scale={[0.0085, 0.0095, 0.009]} />
          <mesh geometry={kit.sphereLo()} material={kit.clay(C.white)} position={[-0.012, 0.009, 0.0105]} scale={0.0048} />
        </group>
      ) : (
        // the dog keeps its own ink nose; a small shine makes it read as a nose at phone size
        <mesh geometry={kit.sphereLo()} material={kit.clay(C.white)} position={[look.noseAt[0] + 0.016, look.noseAt[1] + 0.012, look.noseAt[2] - 0.002]} scale={0.009} />
      )}
      {n ? (
        <group ref={nostrils} position={look.nostrils.at} visible={false}>
          <mesh geometry={kit.sphereLo()} material={kit.clay(NOSTRIL)} position={[-look.nostrils.dx, 0, 0]} scale={[0.0062, 0.0042, 0.004]} />
          <mesh geometry={kit.sphereLo()} material={kit.clay(NOSTRIL)} position={[look.nostrils.dx, 0, 0]} scale={[0.0062, 0.0042, 0.004]} />
        </group>
      ) : null}
      <sprite ref={glow} material={glowMat} position={[look.noseAt[0], look.noseAt[1], look.noseAt[2] + 0.04]} visible={false} />
      <mesh ref={cheekL} geometry={kit.sphere()} material={kit.clay(C.blush)} position={[-ck.at[0], ck.at[1], ck.at[2]]} rotation={[0, -ck.yaw, 0]} visible={false} />
      <mesh ref={cheekR} geometry={kit.sphere()} material={kit.clay(C.blush)} position={ck.at} rotation={[0, ck.yaw, 0]} visible={false} />
      <group position={m.at} rotation={[m.tilt, 0, 0]} scale={m.size}>
        <mesh
          ref={smile}
          geometry={kit.torus(0.034, 0.0085, ARC)}
          material={kit.clay(C.ink)}
          position={[0, 0.006, 0.01]}
          rotation={[0, 0, Math.PI + (Math.PI - ARC) / 2]}
        />
        <mesh ref={rim} geometry={kit.sphere()} material={kit.clay(LIP)} position={[0, 0, -0.003]} visible={false} />
        <mesh ref={cavity} geometry={kit.sphere()} material={kit.clay(PLUM)} visible={false} />
        <mesh ref={tongue} geometry={kit.sphereLo()} material={kit.clay(TONGUE)} position={[0, 0, 0.007]} visible={false} />
        <group ref={teeth} visible={false}>
          <mesh geometry={kit.sphereLo()} material={kit.clay(C.white)} position={[-0.0125, 0, 0.009]} scale={[0.0115, 0.015, 0.007]} />
          <mesh geometry={kit.sphereLo()} material={kit.clay(C.white)} position={[0.0125, 0, 0.009]} scale={[0.0115, 0.015, 0.007]} />
        </group>
        {/* happy open grin: a half-ellipse (flat edge up) with a tongue */}
        <group ref={grin} visible={false}>
          <mesh geometry={kit.dome()} material={kit.clay(LIP)} position={[0, 0.006, -0.003]} rotation={[0, 0, Math.PI]} scale={[0.077, 0.064, 0.012]} />
          <mesh geometry={kit.dome()} material={kit.clay(PLUM)} position={[0, 0.002, 0]} rotation={[0, 0, Math.PI]} scale={[0.066, 0.056, 0.014]} />
          <mesh geometry={kit.sphereLo()} material={kit.clay(TONGUE)} position={[0, -0.036, 0.008]} scale={[0.036, 0.016, 0.009]} />
        </group>
        <mesh ref={press} geometry={kit.capsule(0.017, 0.05)} material={kit.clay(LIP_PRESS)} rotation={[0, 0, Math.PI / 2]} visible={false} />
      </group>
    </>
  );
}
