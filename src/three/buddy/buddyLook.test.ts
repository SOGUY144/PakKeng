import { describe, expect, it } from "vitest";
import { BUDDY_LOOKS, BUDDY_WHO, buddyFraming, FRAMING, mouthBusy, roomyShot } from "./buddyLook";

const PHONE = 366 / 472;
const DESKTOP = 780 / 650;

describe("buddyFraming: the buddy sits beside the child, whole body in view, room for the air", () => {
  for (const who of BUDDY_WHO) {
    const shot = BUDDY_LOOKS[who].shot;
    for (const [name, aspect] of [
      ["phone", PHONE],
      ["desktop", DESKTOP],
    ] as const) {
      it(`${who} on ${name}: feet to ear tips and the whole disc fit`, () => {
        const f = buddyFraming(shot, aspect);
        expect(f.y - f.height / 2).toBeLessThanOrEqual(shot.bottom + 1e-9);
        expect(f.y + f.height / 2).toBeGreaterThanOrEqual(shot.top - 1e-9);
        const w = f.height * aspect;
        expect(f.x - w / 2).toBeLessThanOrEqual(-FRAMING.left + 1e-9);
      });

      it(`${who} on ${name}: the buddy is left of centre with open space on the right for the air`, () => {
        const f = buddyFraming(shot, aspect);
        const w = f.height * aspect;
        expect(f.x).toBeGreaterThan(0);
        expect(f.x + w / 2).toBeGreaterThanOrEqual(FRAMING.right - 1e-9);
      });
    }
  }

  it("a very narrow screen zooms out instead of cutting the body or the air", () => {
    const shot = BUDDY_LOOKS.bunny.shot;
    const f = buddyFraming(shot, 0.5);
    expect(f.height * 0.5).toBeGreaterThanOrEqual(FRAMING.left + FRAMING.right - 1e-9);
  });
});

describe("mouthBusy: when the dog's own ink smile steps aside for our mouth", () => {
  it("resting mouth keeps the model's smile", () => {
    expect(mouthBusy(0, 0, 0)).toBe(false);
    expect(mouthBusy(0.03, 0.02, 0)).toBe(false);
  });
  it("open, pressed lips (ป บ ม) or the happy grin hide it", () => {
    expect(mouthBusy(0.5, 0, 0)).toBe(true);
    expect(mouthBusy(0, 0.6, 0)).toBe(true);
    expect(mouthBusy(0, 0, 1)).toBe(true);
  });
});

describe("roomyShot: the check's scene is one big picture behind the bubble", () => {
  it("leaves room for the happy jump above the ears, more on an upright screen", () => {
    const { shot } = BUDDY_LOOKS.bunny;
    const tall = roomyShot(shot, 0.8);
    const wide = roomyShot(shot, 1.8);
    expect(wide.top - shot.top).toBeCloseTo(0.4);
    expect(tall.top).toBeGreaterThan(wide.top);
    expect(tall.bottom).toBe(shot.bottom);
    expect(buddyFraming(tall, 0.8).height).toBeGreaterThan(buddyFraming(shot, 0.8).height);
  });
});
