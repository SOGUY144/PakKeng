/**
 * ตัวละครที่ใช้เป็น “เพื่อนพูดเก่ง” — ใช้โมเดลเดิม (กระต่าย Bunny.tsx และลูกหมาจากเกมเรียกเพื่อน Friends.tsx) โดยไม่แก้ไฟล์เดิม
 * ปาก จมูก แก้มป่อง และจุดปล่อยลม ติดเข้ากับ “ข้อต่อหัว” ของโมเดลตอนรันไทม์ (buddyRig.findJoint) จึงขยับตามหัว
 * ตัวเลขทุกตัวอยู่ใน “กรอบ” ของตัวละครนั้น: กระต่าย = พิกัดหัว (Bunny.tsx head group), หมา = พิกัดตัวหมา (Friends.tsx)
 * ไฟล์นี้ไม่ import three (ใช้ได้ทั้ง 3D และ 2D)
 */
export type BuddyWho = "bunny" | "dog";
type V3 = [number, number, number];

export interface BuddyLook {
  who: BuddyWho;
  /** Thai name shown in the character picker. */
  name: string;
  /** Rest position of the model's head joint group (how buddyRig finds it). */
  joint: V3;
  /** true: the head moves on the joint's first child (Friends.tsx Hinge), not on the joint itself. */
  jointInner: boolean;
  /** Offset inside the joint so the numbers below are in this look's frame. */
  frame: V3;
  /** Whole-model scale (the dog is smaller than the bunny). */
  scale: number;
  /** Head centre in the frame (success sparks circle it). */
  head: V3;
  /** Draw our own (slightly bigger) nose with nostrils over the model's nose. */
  nose: { at: V3; size: V3; color: string; nostrils: boolean } | null;
  /** Where the nose is (glow + rings + mist start here). */
  noseAt: V3;
  mouth: { at: V3; tilt: number; size: number; teeth: boolean; smile: boolean };
  /** Right cheek (mirrored) that puffs while the lips are pressed. */
  cheek: { at: V3; size: V3; yaw: number };
  /** Emitters: positions in the frame; directions are angles in the screen plane (0 = right, + = up). */
  fx: { mouthAt: V3; mouthDir: number; ringDir: number; mistDir: number; scale: number };
  /** Camera framing: world point the view is centred on (model at the origin). */
  focus: V3;
}

export const BUDDY_YAW = 0.45;

export const BUDDY_LOOKS: Record<BuddyWho, BuddyLook> = {
  bunny: {
    who: "bunny",
    name: "กระต่าย",
    joint: [0, 1.03, 0.03],
    jointInner: false,
    frame: [0, 0, 0],
    scale: 1,
    head: [0, 0.02, 0.1],
    nose: { at: [0, -0.012, 0.336], size: [0.058, 0.042, 0.034], color: "#ff9cbc", nostrils: true },
    noseAt: [0, -0.016, 0.37],
    mouth: { at: [0, -0.097, 0.312], tilt: 0.32, size: 1, teeth: true, smile: true },
    cheek: { at: [0.205, -0.055, 0.262], size: [0.07, 0.042, 0.03], yaw: 0.2 },
    fx: { mouthAt: [0.01, -0.11, 0.335], mouthDir: -0.55, ringDir: -0.12, mistDir: -0.05, scale: 1 },
    focus: [0.16, 1.08, 0],
  },
  dog: {
    who: "dog",
    name: "ลูกหมา",
    joint: [0, 0.5, 0.03],
    jointInner: true,
    frame: [0, -0.5, -0.03],
    scale: 1.45,
    head: [0, 0.64, 0.1],
    nose: null,
    noseAt: [0, 0.607, 0.285],
    mouth: { at: [0, 0.536, 0.27], tilt: 0.22, size: 0.72, teeth: false, smile: false },
    cheek: { at: [0.165, 0.575, 0.17], size: [0.052, 0.033, 0.023], yaw: 0.6 },
    fx: { mouthAt: [0.0, 0.515, 0.285], mouthDir: -0.55, ringDir: -0.12, mistDir: -0.05, scale: 0.7 },
    focus: [0.16, 0.98, 0],
  },
};

export const BUDDY_WHO: BuddyWho[] = ["bunny", "dog"];
