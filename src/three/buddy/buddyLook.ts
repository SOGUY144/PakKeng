/**
 * ตัวละครที่ใช้เป็น “เพื่อนพูดเก่ง” — ใช้โมเดลเดิม (กระต่าย Bunny.tsx และลูกหมาจากเกมเรียกเพื่อน Friends.tsx) โดยไม่แก้ไฟล์เดิม
 * ปาก จมูก แก้มป่อง และจุดปล่อยลม ติดเข้ากับ “ข้อต่อหัว” ของโมเดลตอนรันไทม์ (buddyRig.findJoint) จึงขยับตามหัว
 * ชิ้นเดิมที่เราวาดแทน (จมูกกระต่าย, เส้นยิ้มของหมาตอนอ้าปาก) ซ่อนเฉพาะในสำเนาของฉากนี้ (buddyRig.findPart) ไฟล์โมเดลไม่เปลี่ยน
 * ตัวเลขทุกตัวอยู่ใน “กรอบ” ของตัวละครนั้น: กระต่าย = พิกัดหัว (Bunny.tsx head group), หมา = พิกัดตัวหมา (Friends.tsx)
 * ไฟล์นี้ไม่ import three (ใช้ได้ทั้ง 3D และ 2D)
 */
export type BuddyWho = "bunny" | "dog";
type V3 = [number, number, number];

export interface BuddyShot {
  /** World heights kept in view: below the disc, above the ear tips. */
  bottom: number;
  top: number;
}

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
  /** Our own small heart-shaped nose (drawn instead of the model's round one). */
  nose: { at: V3; color: string; size: number } | null;
  /** The model's nose part (rest position, joint-local) hidden on our copy because `nose` replaces it. */
  modelNose: V3 | null;
  /** The model's own mouth line (rest position, joint-local), hidden while our mouth is open, pressed or grinning. */
  modelMouth: V3 | null;
  /** Where the nose is (glow + sound rings start here). */
  noseAt: V3;
  /** Bottom of the nose: nasal air leak puffs out of the two nostril points here (± dx). */
  nostrils: { at: V3; dx: number };
  mouth: { at: V3; tilt: number; size: number; teeth: boolean; smile: boolean };
  /** Right cheek (mirrored) that puffs while the lips are pressed. */
  cheek: { at: V3; size: V3; yaw: number };
  /** Emitters: positions in the frame; directions are angles in the screen plane (0 = right, + = up). */
  fx: { mouthAt: V3; mouthDir: number; ringDir: number; mistDir: number; scale: number };
  shot: BuddyShot;
}

/** Turned three-quarters toward the child's side of the screen (where the speech bubble is). */
export const BUDDY_YAW = 0.55;

export const BUDDY_LOOKS: Record<BuddyWho, BuddyLook> = {
  bunny: {
    who: "bunny",
    name: "กระต่าย",
    joint: [0, 1.03, 0.03],
    jointInner: false,
    frame: [0, 0, 0],
    scale: 1,
    head: [0, 0.02, 0.1],
    nose: { at: [0, -0.008, 0.336], color: "#ff8fb3", size: 1.3 },
    modelNose: [0, -0.012, 0.325],
    modelMouth: null,
    noseAt: [0, -0.01, 0.36],
    nostrils: { at: [0, -0.024, 0.352], dx: 0.011 },
    mouth: { at: [0, -0.097, 0.312], tilt: 0.32, size: 1, teeth: true, smile: true },
    cheek: { at: [0.205, -0.055, 0.262], size: [0.07, 0.042, 0.03], yaw: 0.2 },
    fx: { mouthAt: [0.01, -0.11, 0.335], mouthDir: -0.32, ringDir: 0.04, mistDir: 0.12, scale: 1 },
    shot: { bottom: -0.34, top: 1.9 },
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
    modelNose: null,
    modelMouth: [0, 0.575, 0.28],
    noseAt: [0, 0.607, 0.285],
    nostrils: { at: [0, 0.592, 0.288], dx: 0.016 },
    mouth: { at: [0, 0.566, 0.284], tilt: 0.15, size: 0.72, teeth: false, smile: false },
    cheek: { at: [0.165, 0.575, 0.17], size: [0.052, 0.033, 0.023], yaw: 0.6 },
    fx: { mouthAt: [0.0, 0.548, 0.298], mouthDir: -0.32, ringDir: 0.04, mistDir: 0.12, scale: 0.7 },
    shot: { bottom: -0.34, top: 1.5 },
  },
};

export const BUDDY_WHO: BuddyWho[] = ["bunny", "dog"];

/**
 * World extents the frame must show around the buddy (model at x = 0): `left` = half the disc + a margin,
 * `right` = how far the mouth air and the nose waves travel. `place` = how far left of centre the buddy sits
 * (as a share of the frame width) when the frame is wide enough.
 */
export const FRAMING = { left: 0.62, right: 1.0, place: 0.12 } as const;

/** The same buddy in a taller picture (the check's scene): room above the ears for the jump, more when upright. */
export function roomyShot(shot: BuddyShot, aspect: number): BuddyShot {
  return { ...shot, top: shot.top + (aspect > 1.2 ? 0.4 : 1.1) };
}

/** Camera framing for a canvas of this aspect (width / height): centre (x, y) and visible height at the buddy. Pure. */
export function buddyFraming(shot: BuddyShot, aspect: number): { x: number; y: number; height: number } {
  const a = Math.max(0.2, aspect);
  let height = shot.top - shot.bottom;
  let width = height * a;
  const need = FRAMING.left + FRAMING.right;
  if (width < need) {
    width = need;
    height = width / a;
  }
  let x = Math.min(FRAMING.place * width, width / 2 - FRAMING.left);
  x = Math.max(x, FRAMING.right - width / 2);
  // extra height (narrow screens) goes above the ears, where the speech bubble is
  return { x, y: shot.bottom + height / 2, height };
}

/** True while our mouth is doing something (open, lips pressed, happy grin): the model's own mouth line then steps aside. */
export function mouthBusy(open: number, lips: number, happy: number): boolean {
  return (open > 0.04 && happy < 0.5) || lips > 0.04 || happy >= 0.5;
}
