import { useRef } from "react";
import { useGameLoop } from "../../lib/hooks";
import type { BuddyController } from "./buddyController";
import { burstSlot, FX_COUNT, FX_POOL, mistSlot, newSlot, puffSlot, ringSlot, sparkSlot, starSlot, type Slot } from "./buddyFx";
import { BUDDY_LOOKS, type BuddyWho } from "./buddyLook";

/**
 * ภาพสำรอง 2D (SVG) ของ “เพื่อนพูดเก่ง” เมื่อเครื่องใช้ WebGL ไม่ได้ — ใช้ buddyDrive และตำแหน่งอนุภาค (buddyFx) ชุดเดียวกับ 3D
 * หน้าตรง ปากและจมูกใหญ่ชัด ลมไหลไปทางขวาของหน้า · อัปเดต attribute ผ่าน ref ทุกเฟรม (ไม่ render React ซ้ำ)
 */
const LINE = "#3a3f55";
const INK = "#2b2433";
const PLUM = "#5b2a48";
const LIP = "#f6a3bd";
const LIP_PRESS = "#ef8aad";
const TONGUE = "#ff8fb0";
const BLUSH = "#f6b6d2";
const ORAL = "#6f9cf6";
const NASAL = "#e8692a";
const MIST = "#f6a274";
const GOLD = "#f5c542";
const BUTTER = "#ffd877";
/** px per world unit (head radius 0.36 ≈ 105 px, the same proportions as the 3D buddy). */
const U = 290;
const RING_ARC_2D = 0.62;
/** In the front view the nose sits mid-face: send short waves sideways, under the eye. */
const RING_DIR_2D = 0.08;
const N = FX_COUNT.low;

interface Face2D {
  head: [number, number];
  mouth: [number, number];
  nose: [number, number];
  mouthEmit: [number, number];
}

const FACE: Record<BuddyWho, Face2D> = {
  bunny: { head: [150, 196], mouth: [158, 246], nose: [160, 212], mouthEmit: [176, 250] },
  dog: { head: [150, 196], mouth: [158, 262], nose: [160, 226], mouthEmit: [176, 266] },
};

/** Local (along the emitter direction θ) → SVG px. */
function px(o: [number, number], s: Slot, theta: number, k: number): [number, number] {
  const c = Math.cos(theta);
  const n = Math.sin(theta);
  return [o[0] + U * k * (s.x * c - s.y * n), o[1] - U * k * (s.x * n + s.y * c)];
}

function BunnyHead() {
  return (
    <g stroke={LINE} strokeWidth="4" strokeLinejoin="round">
      <ellipse cx="150" cy="372" rx="104" ry="78" fill="#fffaf2" />
      <g transform="rotate(-10 112 90)">
        <ellipse cx="112" cy="70" rx="30" ry="78" fill="#fffaf2" />
        <ellipse cx="112" cy="76" rx="15" ry="56" fill="#ffc9d8" stroke="none" />
      </g>
      <g transform="rotate(12 196 86)">
        <ellipse cx="196" cy="66" rx="30" ry="78" fill="#fffaf2" />
        <ellipse cx="196" cy="72" rx="15" ry="56" fill="#ffc9d8" stroke="none" />
      </g>
      <ellipse cx="150" cy="196" rx="116" ry="104" fill="#fffaf2" />
      <ellipse cx="112" cy="182" rx="11" ry="13" fill={INK} stroke="none" />
      <ellipse cx="196" cy="182" rx="11" ry="13" fill={INK} stroke="none" />
      <circle cx="116" cy="177" r="3.5" fill="#fff" stroke="none" />
      <circle cx="200" cy="177" r="3.5" fill="#fff" stroke="none" />
    </g>
  );
}

function DogHead() {
  return (
    <g stroke={LINE} strokeWidth="4" strokeLinejoin="round">
      <ellipse cx="150" cy="372" rx="100" ry="78" fill="#f2e8c4" />
      <ellipse cx="150" cy="196" rx="112" ry="100" fill="#f2e8c4" />
      <ellipse cx="50" cy="196" rx="28" ry="62" fill="#946660" transform="rotate(14 50 160)" />
      <ellipse cx="250" cy="196" rx="28" ry="62" fill="#946660" transform="rotate(-14 250 160)" />
      <ellipse cx="200" cy="176" rx="30" ry="28" fill="#946660" stroke="none" />
      <ellipse cx="158" cy="248" rx="58" ry="40" fill="#fffaf2" />
      <ellipse cx="114" cy="180" rx="11" ry="13" fill={INK} stroke="none" />
      <ellipse cx="200" cy="180" rx="11" ry="13" fill={INK} stroke="none" />
      <circle cx="118" cy="175" r="3.5" fill="#fff" stroke="none" />
      <circle cx="204" cy="175" r="3.5" fill="#fff" stroke="none" />
    </g>
  );
}

export function Buddy2D({ ctl, who, active }: { ctl: BuddyController; who: BuddyWho; active: boolean }) {
  const f = FACE[who];
  const look = BUDDY_LOOKS[who];
  const slot = useRef(newSlot()).current;
  const mouthG = useRef<SVGGElement>(null);
  const cavity = useRef<SVGEllipseElement>(null);
  const tongue = useRef<SVGEllipseElement>(null);
  const teeth = useRef<SVGRectElement>(null);
  const smile = useRef<SVGPathElement>(null);
  const grin = useRef<SVGGElement>(null);
  const press = useRef<SVGRectElement>(null);
  const cheeks = useRef<SVGGElement>(null);
  const nostrils = useRef<SVGGElement>(null);
  const glow = useRef<SVGCircleElement>(null);
  const puffs = useRef<(SVGCircleElement | null)[]>([]);
  const stars = useRef<(SVGPathElement | null)[]>([]);
  const mist = useRef<(SVGCircleElement | null)[]>([]);
  const rings = useRef<(SVGPathElement | null)[]>([]);
  const halos = useRef<(SVGPathElement | null)[]>([]);
  const sparks = useRef<(SVGPathElement | null)[]>([]);

  useGameLoop((now, dtMs) => {
    const o = ctl.tick(dtMs / 1000, now);
    const t = ctl.fxTime;
    const st = o.staticFx;
    const showOpen = o.mouthOpen > 0.04 && o.happy < 0.5;
    const w = 19 * (1 - 0.38 * o.round);
    const h = 2 + 22 * o.mouthOpen;
    cavity.current?.setAttribute("rx", String(w));
    cavity.current?.setAttribute("ry", String(h));
    cavity.current?.setAttribute("cy", String(h * 0.75));
    cavity.current?.setAttribute("visibility", showOpen ? "visible" : "hidden");
    if (tongue.current) {
      tongue.current.setAttribute("rx", String(w * 0.6));
      tongue.current.setAttribute("ry", String(h * 0.36));
      tongue.current.setAttribute("cy", String(h * 1.3));
      tongue.current.setAttribute("visibility", showOpen && o.mouthOpen > 0.18 ? "visible" : "hidden");
    }
    if (teeth.current) {
      teeth.current.setAttribute("y", String(h * 0.75 - h + 1));
      teeth.current.setAttribute("visibility", look.mouth.teeth && showOpen && o.mouthOpen > 0.22 ? "visible" : "hidden");
    }
    smile.current?.setAttribute("visibility", !showOpen && o.happy < 0.5 && o.lips < 0.3 ? "visible" : "hidden");
    grin.current?.setAttribute("visibility", o.happy >= 0.5 ? "visible" : "hidden");
    if (press.current) {
      press.current.setAttribute("visibility", o.lips > 0.04 ? "visible" : "hidden");
      press.current.setAttribute("transform", `scale(${0.55 + 0.45 * o.lips})`);
    }
    if (cheeks.current) {
      cheeks.current.setAttribute("visibility", o.lips > 0.05 ? "visible" : "hidden");
      cheeks.current.style.setProperty("--puff", String(1 + 0.55 * o.lips));
    }
    nostrils.current?.setAttribute("transform", `translate(${f.nose[0]} ${f.nose[1]}) scale(${1 + 0.6 * o.nasalMist})`);
    if (glow.current) {
      const pulse = st ? 0.5 : 0.5 + 0.5 * Math.sin(t * 3);
      glow.current.setAttribute("opacity", String(o.noseGlow * (0.6 + 0.3 * pulse)));
      glow.current.setAttribute("r", String(40 * (1 + 0.12 * pulse)));
    }
    mouthG.current?.setAttribute("transform", `translate(${f.mouth[0]} ${f.mouth[1]})`);

    const fx = look.fx;
    for (let i = 0; i < FX_POOL.puffs + FX_POOL.bursts; i++) {
      const el = puffs.current[i];
      if (!el) continue;
      if (i < FX_POOL.puffs) {
        if (i < N.puffs) puffSlot(i, N.puffs, t, o.oralPuff, st, slot);
        else slot.on = false;
      } else burstSlot(i - FX_POOL.puffs, o.burst, slot);
      const [x, y] = px(f.mouthEmit, slot, fx.mouthDir, 1);
      el.setAttribute("cx", String(x));
      el.setAttribute("cy", String(y));
      el.setAttribute("r", String(slot.on ? U * slot.s : 0));
    }
    for (let i = 0; i < FX_POOL.stars; i++) {
      const el = stars.current[i];
      if (!el) continue;
      if (i < N.stars) starSlot(i, N.stars, t, o.cleanOral * o.oralPuff, st, slot);
      else slot.on = false;
      const [x, y] = px(f.mouthEmit, slot, fx.mouthDir, 1);
      el.setAttribute("transform", `translate(${x} ${y}) scale(${slot.on ? U * slot.s * 1.3 : 0})`);
    }
    for (let i = 0; i < FX_POOL.mist; i++) {
      const el = mist.current[i];
      if (!el) continue;
      if (i < N.mist) mistSlot(i, N.mist, t, o.nasalMist, st, slot);
      else slot.on = false;
      const [x, y] = px(f.nose, slot, fx.mistDir, 1);
      el.setAttribute("cx", String(x));
      el.setAttribute("cy", String(y));
      el.setAttribute("r", String(slot.on ? U * slot.s : 0));
    }
    for (let i = 0; i < FX_POOL.rings; i++) {
      const el = rings.current[i];
      if (!el) continue;
      ringSlot(i, FX_POOL.rings, t, o.nasalRings, st, slot);
      const halo = halos.current[i];
      if (!slot.on || slot.a <= 0.01) {
        el.setAttribute("opacity", "0");
        halo?.setAttribute("opacity", "0");
        continue;
      }
      const r = U * slot.s;
      const a0 = RING_DIR_2D - RING_ARC_2D / 2;
      const a1 = RING_DIR_2D + RING_ARC_2D / 2;
      const [cx, cy] = f.nose;
      const d = `M${cx + r * Math.cos(a0)} ${cy - r * Math.sin(a0)} A${r} ${r} 0 0 0 ${cx + r * Math.cos(a1)} ${cy - r * Math.sin(a1)}`;
      const a = String(Math.min(1, slot.a * 1.15));
      el.setAttribute("d", d);
      el.setAttribute("opacity", a);
      halo?.setAttribute("d", d);
      halo?.setAttribute("opacity", a);
    }
    for (let i = 0; i < FX_POOL.sparks; i++) {
      const el = sparks.current[i];
      if (!el) continue;
      if (i < N.sparks) sparkSlot(i, N.sparks, o.celebrate, o.celebrating, st, slot);
      else slot.on = false;
      const x = f.head[0] + U * slot.x;
      const y = f.head[1] - U * slot.y;
      el.setAttribute("transform", `translate(${x} ${y}) scale(${slot.on ? U * slot.s * 1.5 : 0})`);
    }
  }, active);

  return (
    <svg className="buddy2d" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <radialGradient id="buddy2d-glow">
          <stop offset="0" stopColor="#ffb06e" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ffa060" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffa060" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="150" cy="392" rx="150" ry="26" fill="#dcd0fb" />
      {who === "bunny" ? <BunnyHead /> : <DogHead />}
      <g ref={cheeks} visibility="hidden" className="buddy2d__cheeks">
        <ellipse cx={who === "bunny" ? 92 : 96} cy="226" rx="20" ry="13" fill={BLUSH} />
        <ellipse cx={who === "bunny" ? 216 : 214} cy="226" rx="20" ry="13" fill={BLUSH} />
      </g>
      {who === "bunny" ? (
        <g>
          <ellipse cx="92" cy="226" rx="17" ry="10" fill={BLUSH} />
          <ellipse cx="216" cy="226" rx="17" ry="10" fill={BLUSH} />
          <ellipse cx={f.nose[0]} cy={f.nose[1] - 4} rx="17" ry="12" fill="#ff9cbc" stroke={LINE} strokeWidth="3" />
          <path d={`M${f.nose[0]} ${f.nose[1] + 8} V${f.mouth[1] - 4}`} stroke={INK} strokeWidth="3" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <ellipse cx="100" cy="226" rx="15" ry="9" fill={BLUSH} />
          <ellipse cx="212" cy="226" rx="15" ry="9" fill={BLUSH} />
          <ellipse cx={f.nose[0]} cy={f.nose[1] - 4} rx="22" ry="15" fill={INK} />
          <ellipse cx={f.nose[0] + 7} cy={f.nose[1] - 9} rx="5" ry="3" fill="#fff" />
        </g>
      )}
      <g ref={nostrils}>
        <ellipse cx="-6" cy="0" rx="3.4" ry="2.4" fill={who === "bunny" ? "#c0507a" : "#5a4a5e"} />
        <ellipse cx="6" cy="0" rx="3.4" ry="2.4" fill={who === "bunny" ? "#c0507a" : "#5a4a5e"} />
      </g>
      <circle ref={glow} cx={f.nose[0]} cy={f.nose[1] - 2} r="40" fill="url(#buddy2d-glow)" opacity="0" />
      <g ref={mouthG}>
        <path ref={smile} d="M-13 0 q13 12 26 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        <ellipse ref={cavity} cx="0" cy="0" rx="18" ry="4" fill={PLUM} stroke={LIP} strokeWidth="4" visibility="hidden" />
        <ellipse ref={tongue} cx="0" cy="0" rx="10" ry="4" fill={TONGUE} visibility="hidden" />
        <rect ref={teeth} x="-8" y="0" width="16" height="9" rx="3" fill="#fff" visibility="hidden" />
        <g ref={grin} visibility="hidden">
          <path d="M-22 -2 h44 a22 22 0 0 1 -44 0 z" fill={PLUM} stroke={LIP} strokeWidth="4" strokeLinejoin="round" />
          <ellipse cx="0" cy="12" rx="11" ry="5" fill={TONGUE} />
        </g>
        <rect ref={press} x="-20" y="-6" width="40" height="12" rx="6" fill={LIP_PRESS} visibility="hidden" />
      </g>
      {Array.from({ length: FX_POOL.puffs + FX_POOL.bursts }, (_, i) => (
        <circle
          key={`p${i}`}
          ref={(el) => {
            puffs.current[i] = el;
          }}
          r="0"
          fill={ORAL}
          opacity="0.62"
        />
      ))}
      {Array.from({ length: FX_POOL.stars }, (_, i) => (
        <path
          key={`s${i}`}
          ref={(el) => {
            stars.current[i] = el;
          }}
          d="M0 -1 L0.32 0 L0 1 L-0.32 0 Z"
          fill={BUTTER}
          transform="scale(0)"
        />
      ))}
      {Array.from({ length: FX_POOL.rings }, (_, i) => (
        <path
          key={`h${i}`}
          ref={(el) => {
            halos.current[i] = el;
          }}
          fill="none"
          stroke="#fff"
          strokeWidth="11"
          strokeLinecap="round"
          opacity="0"
        />
      ))}
      {Array.from({ length: FX_POOL.rings }, (_, i) => (
        <path
          key={`r${i}`}
          ref={(el) => {
            rings.current[i] = el;
          }}
          fill="none"
          stroke={NASAL}
          strokeWidth="6"
          strokeLinecap="round"
          opacity="0"
        />
      ))}
      {Array.from({ length: FX_POOL.mist }, (_, i) => (
        <circle
          key={`m${i}`}
          ref={(el) => {
            mist.current[i] = el;
          }}
          r="0"
          fill={MIST}
          stroke="#fff"
          strokeWidth="2.5"
          opacity="0.85"
        />
      ))}
      {Array.from({ length: FX_POOL.sparks }, (_, i) => (
        <path
          key={`k${i}`}
          ref={(el) => {
            sparks.current[i] = el;
          }}
          d="M0 -1 L0.32 0 L0 1 L-0.32 0 Z"
          fill={GOLD}
          transform="scale(0)"
        />
      ))}
    </svg>
  );
}
