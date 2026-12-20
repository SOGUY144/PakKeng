/**
 * ตำแหน่งอนุภาคของ “เพื่อนพูดเก่ง” เป็นฟังก์ชันล้วนของ (ช่อง i, เวลา, ระดับ) — ไม่มีสถานะต่อเฟรม ไม่จองหน่วยความจำ
 * ฉาก 3D และภาพทดสอบจึงได้ภาพเดิมทุกครั้งที่เวลาเท่ากัน · จำนวนช่องคงที่ (FX_POOL) ตามระดับคุณภาพ (FX_COUNT)
 * พิกัดอยู่ในกรอบของจุดปล่อยแต่ละจุด: ลมปาก/ควันลม = ไหลไปทาง +X, คลื่นเสียง/ดาวฉลอง = ระนาบที่หันเข้ากล้อง
 * โหมดลดการเคลื่อนไหว (staticFx): ตำแหน่งนิ่ง ไม่ขึ้นกับเวลา จำนวนเครื่องหมายบอกระดับแทน
 */
export type FxTier = "high" | "medium" | "low";

/** Instanced-mesh sizes (hard caps): nothing is ever created per frame. */
export const FX_POOL = { puffs: 18, bursts: 4, stars: 3, mist: 10, rings: 4, sparks: 16 } as const;

/** Slots used per graphics tier (cheap Android = "low"). */
export const FX_COUNT: Record<FxTier, { puffs: number; mist: number; sparks: number; stars: number }> = {
  high: { puffs: 18, mist: 10, sparks: 16, stars: 3 },
  medium: { puffs: 14, mist: 8, sparks: 12, stars: 3 },
  low: { puffs: 9, mist: 6, sparks: 8, stars: 2 },
};

export interface Slot {
  on: boolean;
  x: number;
  y: number;
  z: number;
  /** Size (world units). */
  s: number;
  /** Strength 0..1 (opacity for rings; others fade through size). */
  a: number;
}

export function newSlot(): Slot {
  return { on: false, x: 0, y: 0, z: 0, s: 0, a: 0 };
}

const frac = (v: number) => v - Math.floor(v);
/** Spread-out threshold per slot (golden ratio): a level L shows ≈ L of the slots, evenly mixed. */
const thr = (i: number) => frac(i * 0.618034 + 0.31);
const off = (o: Slot) => {
  o.on = false;
  o.s = 0;
  o.a = 0;
  return o;
};
const set = (o: Slot, x: number, y: number, z: number, s: number, a = 1) => {
  o.on = s > 0.0005;
  o.x = x;
  o.y = y;
  o.z = z;
  o.s = o.on ? s : 0;
  o.a = a;
  return o;
};
const fade = (u: number) => Math.min(1, u * 7) * (1 - u * u * u);

const STATIC_PUFF = [
  [0.1, 0.0, 0.034, 0.02],
  [0.24, -0.012, 0.046, 0.36],
  [0.4, -0.03, 0.058, 0.68],
] as const;

/** Air from the mouth, flowing along +X. */
export function puffSlot(i: number, n: number, t: number, level: number, staticFx: boolean, o: Slot): Slot {
  if (level <= 0) return off(o);
  const size = 0.6 + 0.4 * level;
  if (staticFx) {
    const p = STATIC_PUFF[i];
    if (!p || level < p[3]) return off(o);
    return set(o, p[0], p[1], 0, p[2] * size);
  }
  if (thr(i) >= level) return off(o);
  const u = frac(t * 1.5 + i / n);
  return set(
    o,
    0.04 + u * 0.62,
    Math.sin(i * 2.399) * 0.04 * u - 0.05 * u * u,
    Math.cos(i * 1.7) * 0.05 * u,
    (0.03 + 0.065 * u) * size * fade(u),
  );
}

/** Plosive release (ป บ): a short fan of puffs that flies out as `burst` decays 1 → 0. */
export function burstSlot(i: number, burst: number, o: Slot): Slot {
  if (burst <= 0.02) return off(o);
  const u = 1 - burst;
  const a = (-0.5 + i / (FX_POOL.bursts - 1)) * 0.95;
  const r = 0.05 + 0.24 * (1 - (1 - u) * (1 - u));
  return set(o, Math.cos(a) * r, Math.sin(a) * r, 0, 0.055 * Math.sqrt(burst) * (0.8 + 0.5 * u));
}

/** Little sparkles riding the mouth air when it is clean (only mouth air). */
export function starSlot(i: number, n: number, t: number, level: number, staticFx: boolean, o: Slot): Slot {
  if (level <= 0.05) return off(o);
  if (staticFx) return i === 0 ? set(o, 0.3, 0.075, 0, 0.04 * level) : off(o);
  const u = frac(t * 1.5 + (i + 0.5) / n);
  return set(o, 0.08 + u * 0.56, 0.06 * Math.sin(i * 2.1 + 1) + 0.02, 0.02, 0.038 * level * fade(u));
}

const STATIC_RING = [
  [0.13, 0.0, 1],
  [0.19, 0.34, 0.85],
  [0.25, 0.67, 0.7],
] as const;

/** Nasal resonance: sound-wave arcs growing out of the nose (radius = s, opacity = a). */
export function ringSlot(i: number, n: number, t: number, level: number, staticFx: boolean, o: Slot): Slot {
  if (level <= 0) return off(o);
  if (staticFx) {
    const r = STATIC_RING[i];
    if (!r || level <= r[1]) return off(o);
    return set(o, 0, 0, 0, r[0], level * r[2]);
  }
  const u = frac(t * 1.1 + i / n);
  // starts just past the cheek and eye beside the nose, so the waves never sit on the face itself
  return set(o, 0, 0, 0, 0.12 + 0.22 * u, level * Math.min(1, u * 6) * (1 - u));
}

const STATIC_MIST = [
  [0.1, 0.0, 0.04, 0.02],
  [0.21, 0.05, 0.055, 0.5],
] as const;

/** Nasal air leak: soft smoke puffs drifting up out of the nostrils (+X = drift, +Y = up). */
export function mistSlot(i: number, n: number, t: number, level: number, staticFx: boolean, o: Slot): Slot {
  if (level <= 0) return off(o);
  const size = 0.6 + 0.4 * level;
  if (staticFx) {
    const p = STATIC_MIST[i];
    if (!p || level < p[3]) return off(o);
    return set(o, p[0], p[1], 0, p[2] * size);
  }
  if (thr(i + 3) >= level) return off(o);
  const u = frac(t * 0.8 + i / n);
  // leaves the nostrils sideways (under the eye), then rises like smoke once clear of the face
  return set(
    o,
    0.03 + 0.3 * u + Math.sin(t * 2 + i) * 0.012 * u,
    -0.01 + 0.22 * u * u + Math.cos(t * 1.7 + i * 2) * 0.01 * u,
    Math.cos(i * 1.3) * 0.04 * u,
    (0.03 + 0.075 * u) * size * Math.min(1, u * 6) * Math.pow(1 - u, 1.1),
  );
}

/**
 * Success: a ring of sparks bursting out around the head (p = celebration progress 0..1).
 * Reduced motion: five still stars around the head while the celebration lasts — no burst.
 */
export function sparkSlot(i: number, n: number, p: number, celebrating: boolean, staticFx: boolean, o: Slot): Slot {
  if (!celebrating) return off(o);
  if (staticFx) {
    if (i >= 5) return off(o);
    const a = 0.5 + (i / 5) * Math.PI * 2;
    return set(o, Math.cos(a) * 0.44, Math.sin(a) * 0.4 + 0.05, 0.1, 0.038);
  }
  if (p <= 0) return off(o);
  const a = (i / n) * Math.PI * 2 + 0.3 * Math.sin(i * 7.1);
  const e = 1 - (1 - p) * (1 - p);
  const r = 0.26 + 0.3 * e * (0.8 + 0.4 * frac(i * 0.37));
  return set(o, Math.cos(a) * r * 1.1, Math.sin(a) * r + 0.1 * p, 0.1, 0.045 * Math.pow(1 - p, 0.7) * Math.min(1, p * 10));
}
