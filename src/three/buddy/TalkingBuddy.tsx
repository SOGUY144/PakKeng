import { createPortal, useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { bump, CALM, damp, frameDt } from "../anim";
import type { Tier } from "../gfx";
import { useKit } from "../kitContext";
import { Bunny } from "../models/Bunny";
import { bunnyDrive, type BunnyDrive } from "../models/drives";
import { Friend, type FriendPose } from "../models/Friends";
import type { BuddyController } from "./buddyController";
import { BuddyEffects } from "./BuddyEffects";
import { BuddyFace } from "./BuddyFace";
import { BUDDY_LOOKS, BUDDY_YAW, mouthBusy, type BuddyWho } from "./buddyLook";
import { findJoint, findPart } from "./buddyRig";

/**
 * “เพื่อนพูดเก่ง” ในฉาก 3D: โมเดลเดิม (กระต่าย หรือ ลูกหมาจากเกมเรียกเพื่อน) ยืนเต็มตัวบนแผ่นกลมสีชมพู
 * หันสามในสี่ไปทางฝั่งของน้อง (ทางกรอบคำพูด) ลมจึงพุ่งไปทางที่ว่างของจอ
 * ปาก/จมูก/ลม ถูก portal เข้าไปในข้อต่อหัวของโมเดล (ขยับตามหัว) — ไม่แก้ไฟล์โมเดลเดิม
 * จมูกกลมเดิมของกระต่ายถูกซ่อนในสำเนานี้ (เราวาดจมูกรูปหัวใจเล็ก ๆ แทน) · เส้นยิ้มหมึกของหมาซ่อนเฉพาะตอนปากเราขยับ
 * ท่าทาง: ฟัง = เอนเข้าหาน้องเล็กน้อย (หมาหูตั้ง), สำเร็จ = ท่าดีใจของโมเดลเอง + กระโดดเบา ๆ, ลองใหม่ = เอียงหัวสงสัย (ไม่เศร้า)
 */
const DISC = "#ffd9e6";
const DISC_EDGE = "#f8bfd3";

export function TalkingBuddy({ ctl, who, tier }: { ctl: BuddyController; who: BuddyWho; tier: Tier }) {
  const kit = useKit();
  const look = BUDDY_LOOKS[who];
  const model = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const [joint, setJoint] = useState<THREE.Object3D | null>(null);
  const mouthPart = useRef<THREE.Object3D | null>(null);
  const bunny = useRef<BunnyDrive>(bunnyDrive({ reduced: ctl.c.reduced }));
  const pose = useRef<FriendPose>({ listening: false, happy: 0, asking: 0, reduced: ctl.c.reduced });
  const st = useRef({ cheer: ctl.cheer, ask: ctl.ask, lean: 0, tilt: 0 });

  useLayoutEffect(() => {
    const j = model.current ? findJoint(model.current, look.joint, look.jointInner) : null;
    // swap parts on this copy only, before anything of ours is portalled into the joint
    const nose = j && look.modelNose ? findPart(j, look.modelNose) : null;
    if (nose) nose.visible = false;
    const mouth = j && look.modelMouth ? findPart(j, look.modelMouth) : null;
    mouthPart.current = mouth;
    setJoint(j);
    return () => {
      if (nose) nose.visible = true;
      if (mouth) mouth.visible = true;
      mouthPart.current = null;
    };
  }, [look]);

  useFrame((_, dtRaw) => {
    const dt = frameDt(dtRaw);
    const o = ctl.out;
    const s = st.current;
    const reduced = ctl.c.reduced;
    bunny.current.reduced = reduced;
    pose.current.reduced = reduced;
    pose.current.listening = o.listening > 0.5;
    if (ctl.cheer !== s.cheer) {
      s.cheer = ctl.cheer;
      bunny.current.cheer += 1;
      pose.current.happy += 1;
    }
    if (ctl.ask !== s.ask) {
      s.ask = ctl.ask;
      pose.current.asking += 1;
    }
    // the dog's ink smile steps aside while our mouth (drawn in the same place) is open, pressed or grinning
    const mm = mouthPart.current;
    if (mm) mm.visible = !mouthBusy(o.mouthOpen, o.lips, o.happy);
    const motion = reduced ? CALM.amp : 1;
    s.lean = damp(s.lean, o.listening, 6, dt);
    s.tilt = damp(s.tilt, o.state === "tryAgain" ? 1 : 0, 5, dt);
    const b = body.current;
    if (b) {
      // a small extra hop of our own, timed by the celebration (so a held screenshot shows it too)
      const hop = o.celebrating ? bump(o.celebrate / 0.55) * 0.07 * motion : 0;
      b.position.y = hop;
      b.rotation.x = 0.07 * s.lean * motion;
      // the dog tilts its own head on "asking"; the bunny tilts its whole body a little
      b.rotation.z = who === "bunny" ? -0.08 * s.tilt * motion : 0;
    }
  });

  const overlay = (
    <group position={look.frame}>
      <BuddyFace ctl={ctl} look={look} />
      <BuddyEffects ctl={ctl} look={look} tier={tier} />
    </group>
  );

  return (
    <group rotation={[0, BUDDY_YAW, 0]}>
      {/* soft pink disc the buddy stands on, beside the child */}
      <mesh geometry={kit.sphere()} material={kit.clay(DISC_EDGE)} position={[0, -0.015, 0]} scale={[0.6, 0.05, 0.6]} receiveShadow />
      <mesh geometry={kit.sphere()} material={kit.clay(DISC)} position={[0, 0.0, 0]} scale={[0.54, 0.045, 0.54]} receiveShadow />
      <group ref={body} position={[0, 0.035, 0]}>
        <group ref={model} scale={look.scale}>
          {who === "bunny" ? <Bunny drive={bunny} /> : <Friend kind="dog" pose={pose} />}
        </group>
        {/* found the head joint → ride on it; otherwise (the model changed) sit at its rest position */}
        {joint ? (
          createPortal(overlay, joint)
        ) : (
          <group scale={look.scale}>
            <group position={look.joint}>{overlay}</group>
          </group>
        )}
      </group>
    </group>
  );
}
