import { describe, expect, it } from "vitest";
import { burstSlot, FX_COUNT, FX_POOL, mistSlot, newSlot, puffSlot, ringSlot, sparkSlot, starSlot, type FxTier } from "./buddyFx";

const TIERS: FxTier[] = ["high", "medium", "low"];
const TIMES = [0, 0.13, 0.5, 1.7, 9.3];

type Layout = typeof puffSlot;

function visible(fn: Layout, n: number, t: number, level: number, staticFx = false): number {
  const s = newSlot();
  let k = 0;
  for (let i = 0; i < n; i++) if (fn(i, n, t, level, staticFx, s).on) k++;
  return k;
}

describe("buddyFx: pooled particles with hard caps", () => {
  it("every tier stays within the fixed pools (instanced meshes are sized once)", () => {
    for (const tier of TIERS) {
      const c = FX_COUNT[tier];
      expect(c.puffs).toBeLessThanOrEqual(FX_POOL.puffs);
      expect(c.mist).toBeLessThanOrEqual(FX_POOL.mist);
      expect(c.sparks).toBeLessThanOrEqual(FX_POOL.sparks);
      expect(c.stars).toBeLessThanOrEqual(FX_POOL.stars);
    }
    expect(FX_COUNT.low.puffs).toBeLessThan(FX_COUNT.high.puffs);
    expect(FX_POOL.puffs + FX_POOL.bursts + FX_POOL.mist + FX_POOL.sparks + FX_POOL.stars + FX_POOL.rings).toBeLessThanOrEqual(64);
  });

  it("level 0 → every slot of every effect is off", () => {
    for (const fn of [puffSlot, mistSlot, ringSlot, starSlot] as Layout[]) {
      for (const t of TIMES) {
        expect(visible(fn, 12, t, 0)).toBe(0);
        expect(visible(fn, 12, t, 0, true)).toBe(0);
      }
    }
    const s = newSlot();
    for (let i = 0; i < FX_POOL.bursts; i++) expect(burstSlot(i, 0, s).on).toBe(false);
    for (let i = 0; i < 12; i++) expect(sparkSlot(i, 12, 0, false, false, s).on).toBe(false);
  });

  it("a higher level shows more puffs (averaged over time)", () => {
    const avg = (fn: Layout, level: number) => TIMES.reduce((n, t) => n + visible(fn, 16, t, level), 0) / TIMES.length;
    expect(avg(puffSlot, 0.3)).toBeLessThan(avg(puffSlot, 0.9));
    expect(avg(mistSlot, 0.3)).toBeLessThan(avg(mistSlot, 0.9));
  });

  it("static indicators (reduced motion) do not move with time and show more marks for a higher level", () => {
    for (const fn of [puffSlot, mistSlot, ringSlot, starSlot] as Layout[]) {
      const a = newSlot();
      const b = newSlot();
      for (let i = 0; i < 6; i++) {
        fn(i, 6, 0.2, 0.8, true, a);
        fn(i, 6, 7.9, 0.8, true, b);
        expect(b).toEqual(a);
      }
    }
    expect(visible(ringSlot, 4, 0, 0.3, true)).toBeLessThan(visible(ringSlot, 4, 0, 0.95, true));
    expect(visible(puffSlot, 6, 0, 0.3, true)).toBeLessThan(visible(puffSlot, 6, 0, 0.95, true));
  });

  it("success sparks fly only while celebrating; reduced motion shows a few still stars instead of a burst", () => {
    const s = newSlot();
    const moving = [0.1, 0.5].map((p) => sparkSlot(3, 12, p, true, false, s).x);
    expect(moving[0]).not.toBeCloseTo(moving[1], 3);
    const still = [0.1, 0.5].map((p) => sparkSlot(3, 12, p, true, true, s).x);
    expect(still[0]).toBeCloseTo(still[1], 9);
    let n = 0;
    for (let i = 0; i < 12; i++) if (sparkSlot(i, 12, 0.5, true, true, s).on) n++;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(6);
  });

  it("sizes stay finite and positive for visible slots", () => {
    const s = newSlot();
    for (const fn of [puffSlot, mistSlot, ringSlot, starSlot] as Layout[]) {
      for (const t of TIMES) {
        for (let i = 0; i < 10; i++) {
          fn(i, 10, t, 0.7, false, s);
          if (s.on) {
            expect(Number.isFinite(s.s)).toBe(true);
            expect(s.s).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});
