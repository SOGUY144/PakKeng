import { useRef } from "react";
import { useGameLoop } from "../../lib/hooks";
import type { BuddyController } from "./buddyController";
import { burstSlot, FX_COUNT, FX_POOL, mistSlot, newSlot, puffSlot, ringSlot, sparkSlot, starSlot, type Slot } from "./buddyFx";
import { BUDDY_LOOKS, type BuddyWho } from "./buddyLook";

/**
 * ภาพสำรอง 2D (SVG) ของ “เพื่อนพูดเก่ง” เมื่อเครื่องใช้ WebGL ไม่ได้ — ใช้ buddyDrive และตำแหน่งอนุภาค (buddyFx) ชุดเดียวกับ 3D
 * จัดภาพแบบเดียวกับ 3D: ยืนเต็มตัวบนแผ่นกลมสีชมพู ค่อนไปทางซ้าย หน้าหันสามในสี่ไปทางขวา (ทางกรอบคำพูด)
 * จมูกและปากจึงอยู่ใกล้ขอบหน้าด้านขวา: คลื่นเสียงจมูกออกไปทางขวาระหว่างตากับแก้ม ควันลมจมูกลอยใต้ตา ไม่ทับแก้ม
 * อัปเดต attribute ผ่าน ref ทุกเฟรม (ไม่ render React ซ้ำ)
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
const NOSE = "#ff9cbc";
const NOSTRIL = "#d0628a";
const DISC = "#ffd9e6";
const DISC_EDGE = "#f8bfd3";
/** px per world unit (head radius 0.36 ≈ 100 px, the same proportions as the 3D buddy). */
const U = 280;
/** Sound waves leave the nose to the right, between the far eye (above) and the far cheek (below). */
const RING_DIR_2D = 0.12;
const RING_ARC_2D = 0.62;
/** Leak smoke leaves the nostrils sideways (under the far eye), rising once clear of the face. */
const MIST_DIR_2D = -0.05;
const N = FX_COUNT.low;

type P = [number, number];
interface Face2D {
  head: P;
  mouth: P;
  /** Sound rings start here (centre of the nose). */
  nose: P;
  /** Leak smoke starts here (the nostrils). */
  nostrils: P;
  mouthEmit: P;
  /** Cheeks that puff while the lips are pressed: near (big) and far (small, at the head's edge). */
  cheeks: [P, P];
}

const FACE: Record<BuddyWho, Face2D> = {
  bunny: { head: [140, 205], mouth: [180, 241], nose: [184, 211], nostrils: [185, 218], mouthEmit: [194, 247], cheeks: [[126, 230], [221, 241]] },
  dog: { head: [140, 207], mouth: [190, 244], nose: [190, 212], nostrils: [191, 219], mouthEmit: [204, 251], cheeks: [[124, 236], [232, 246]] },
};

/** Local (along the emitter direction θ) → SVG px. */
function px(o: P, s: Slot, theta: number): P {
  const c = Math.cos(theta);
  const n = Math.sin(theta);
  return [o[0] + U * (s.x * c - s.y * n), o[1] - U * (s.x * n + s.y * c)];
}

function Disc() {
  return (
    <g>
      <ellipse cx="140" cy="416" rx="124" ry="22" fill={DISC_EDGE} />
      <ellipse cx="140" cy="411" rx="112" ry="17" fill={DISC} />
    </g>
  );
}

function BunnyBody() {
  const fur = "#fffaf2";
  return (
    <g stroke={LINE} strokeWidth="4" strokeLinejoin="round">
      <ellipse cx="108" cy="402" rx="27" ry="12" fill={fur} />
      <ellipse cx="172" cy="404" rx="27" ry="12" fill={fur} />
      <ellipse cx="138" cy="338" rx="76" ry="70" fill={fur} />
      <ellipse cx="152" cy="350" rx="44" ry="46" fill="#fff1ea" stroke="none" />
      <ellipse cx="206" cy="326" rx="15" ry="31" fill={fur} transform="rotate(-20 206 326)" />
      <ellipse cx="72" cy="326" rx="15" ry="31" fill={fur} transform="rotate(16 72 326)" />
      {/* ears behind the head: the far one tilts away */}
      <g transform="rotate(16 176 96)">
        <ellipse cx="176" cy="74" rx="25" ry="70" fill={fur} />
        <ellipse cx="176" cy="80" rx="12" ry="50" fill="#ffc9d8" stroke="none" />
      </g>
      <g transform="rotate(-6 112 96)">
        <ellipse cx="112" cy="76" rx="27" ry="72" fill={fur} />
        <ellipse cx="114" cy="82" rx="13" ry="52" fill="#ffc9d8" stroke="none" />
      </g>
      <ellipse cx="140" cy="205" rx="100" ry="90" fill={fur} />
      <ellipse cx="140" cy="190" rx="11" ry="13.5" fill={INK} stroke="none" />
      <ellipse cx="206" cy="186" rx="9" ry="12.5" fill={INK} stroke="none" />
      <circle cx="144" cy="184" r="3.6" fill="#fff" stroke="none" />
      <circle cx="209" cy="181" r="3" fill="#fff" stroke="none" />
      <ellipse cx="126" cy="230" rx="19" ry="11" fill={BLUSH} stroke="none" />
      <ellipse cx="221" cy="241" rx="8" ry="7" fill={BLUSH} stroke="none" />
      {/* small heart nose */}
      <path d="M184 221 C177 216 172 211 173 206.5 C174 201.5 180 200.5 184 205 C188 200.5 194 201.5 195 206.5 C196 211 191 216 184 221 Z" fill={NOSE} strokeWidth="2.5" />
      <circle cx="178.5" cy="205" r="2.4" fill="#fff" stroke="none" />
    </g>
  );
}

function DogBody() {
  const fur = "#f2e8c4";
  const spot = "#946660";
  return (
    <g stroke={LINE} strokeWidth="4" strokeLinejoin="round">
      <ellipse cx="110" cy="402" rx="26" ry="12" fill={fur} />
      <ellipse cx="172" cy="404" rx="26" ry="12" fill={fur} />
      <ellipse cx="138" cy="340" rx="74" ry="66" fill={fur} />
      <ellipse cx="152" cy="352" rx="42" ry="42" fill="#fffaf2" stroke="none" />
      <ellipse cx="206" cy="330" rx="15" ry="30" fill={fur} transform="rotate(-20 206 330)" />
      <ellipse cx="72" cy="330" rx="15" ry="30" fill={fur} transform="rotate(16 72 330)" />
      <ellipse cx="140" cy="284" rx="64" ry="12" fill="#f27aa0" />
      <circle cx="168" cy="296" r="9" fill="#ffd877" />
      <ellipse cx="140" cy="207" rx="96" ry="86" fill={fur} />
      <ellipse cx="206" cy="182" rx="24" ry="22" fill={spot} stroke="none" />
      {/* floppy ears hang over the head's sides */}
      <ellipse cx="60" cy="214" rx="24" ry="56" fill={spot} transform="rotate(14 60 170)" />
      <ellipse cx="232" cy="200" rx="17" ry="48" fill={spot} transform="rotate(-16 232 160)" />
      <ellipse cx="140" cy="190" rx="11" ry="13.5" fill={INK} stroke="none" />
      <ellipse cx="206" cy="186" rx="9" ry="12.5" fill={INK} stroke="none" />
      <circle cx="144" cy="184" r="3.6" fill="#fff" stroke="none" />
      <circle cx="209" cy="181" r="3" fill="#fff" stroke="none" />
      <ellipse cx="186" cy="234" rx="40" ry="28" fill="#fffaf2" />
      <ellipse cx="124" cy="236" rx="15" ry="9" fill={BLUSH} stroke="none" />
      <ellipse cx="190" cy="212" rx="14" ry="10" fill={INK} stroke="none" />
      <ellipse cx="194" cy="208" rx="4" ry="2.5" fill="#fff" stroke="none" />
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
    const w = 17 * (1 - 0.38 * o.round);
    const h = 2 + 20 * o.mouthOpen;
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
    // the closed mouth line (bunny "w", the dog's ink smile) steps aside while the mouth moves
    smile.current?.setAttribute("visibility", !showOpen && o.happy < 0.5 && o.lips < 0.04 ? "visible" : "hidden");
    grin.current?.setAttribute("visibility", o.happy >= 0.5 ? "visible" : "hidden");
    if (press.current) {
      press.current.setAttribute("visibility", o.lips > 0.04 ? "visible" : "hidden");
      press.current.setAttribute("transform", `scale(${0.55 + 0.45 * o.lips})`);
    }
    if (cheeks.current) {
      cheeks.current.setAttribute("visibility", o.lips > 0.05 ? "visible" : "hidden");
      cheeks.current.style.setProperty("--puff", String(1 + 0.55 * o.lips));
    }
    if (nostrils.current) {
      nostrils.current.setAttribute("visibility", o.nasalMist > 0.04 ? "visible" : "hidden");
      nostrils.current.setAttribute("transform", `translate(${f.nostrils[0]} ${f.nostrils[1] - 3}) scale(${0.7 + 0.6 * o.nasalMist})`);
    }
    if (glow.current) {
      const pulse = st ? 0.5 : 0.5 + 0.5 * Math.sin(t * 3);
      const level = Math.max(o.noseGlow, 0.5 * Math.max(o.nasalRings, o.nasalMist));
      glow.current.setAttribute("opacity", String(level * (0.6 + 0.3 * pulse)));
      glow.current.setAttribute("r", String(30 * (1 + 0.12 * pulse)));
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
      const [x, y] = px(f.mouthEmit, slot, fx.mouthDir);
      el.setAttribute("cx", String(x));
      el.setAttribute("cy", String(y));
      el.setAttribute("r", String(slot.on ? U * slot.s : 0));
    }
    for (let i = 0; i < FX_POOL.stars; i++) {
      const el = stars.current[i];
      if (!el) continue;
      if (i < N.stars) starSlot(i, N.stars, t, o.cleanOral * o.oralPuff, st, slot);
      else slot.on = false;
      const [x, y] = px(f.mouthEmit, slot, fx.mouthDir);
      el.setAttribute("transform", `translate(${x} ${y}) scale(${slot.on ? U * slot.s * 1.3 : 0})`);
    }
    for (let i = 0; i < FX_POOL.mist; i++) {
      const el = mist.current[i];
      if (!el) continue;
      if (i < N.mist) mistSlot(i, N.mist, t, o.nasalMist, st, slot);
      else slot.on = false;
      const [x, y] = px(f.nostrils, slot, MIST_DIR_2D);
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
    <svg className="buddy2d" viewBox="0 0 360 440" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        <radialGradient id="buddy2d-glow">
          <stop offset="0" stopColor="#ffb06e" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ffa060" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffa060" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Disc />
      {who === "bunny" ? <BunnyBody /> : <DogBody />}
      <g ref={cheeks} visibility="hidden" className="buddy2d__cheeks">
        <ellipse cx={f.cheeks[0][0]} cy={f.cheeks[0][1]} rx="20" ry="13" fill={BLUSH} />
        <ellipse cx={f.cheeks[1][0]} cy={f.cheeks[1][1]} rx="10" ry="9" fill={BLUSH} />
      </g>
      <circle ref={glow} cx={f.nose[0]} cy={f.nose[1]} r="30" fill="url(#buddy2d-glow)" opacity="0" />
      {who === "bunny" ? (
        <g ref={nostrils} visibility="hidden">
          <ellipse cx="-4.5" cy="0" rx="2.3" ry="1.7" fill={NOSTRIL} />
          <ellipse cx="4.5" cy="0" rx="2.3" ry="1.7" fill={NOSTRIL} />
        </g>
      ) : null}
      <g ref={mouthG}>
        <path
          ref={smile}
          d={who === "bunny" ? "M-11 -2 q5.5 7 11 0 q5.5 7 11 0" : "M-14 -4 q7 9 14 0 q7 9 14 0"}
          fill="none"
          stroke={INK}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <ellipse ref={cavity} cx="0" cy="0" rx="17" ry="4" fill={PLUM} stroke={LIP} strokeWidth="4" visibility="hidden" />
        <ellipse ref={tongue} cx="0" cy="0" rx="10" ry="4" fill={TONGUE} visibility="hidden" />
        <rect ref={teeth} x="-7" y="0" width="14" height="8" rx="3" fill="#fff" visibility="hidden" />
        <g ref={grin} visibility="hidden">
          <path d="M-20 -2 h40 a20 20 0 0 1 -40 0 z" fill={PLUM} stroke={LIP} strokeWidth="4" strokeLinejoin="round" />
          <ellipse cx="0" cy="11" rx="10" ry="4.5" fill={TONGUE} />
        </g>
        <rect ref={press} x="-18" y="-5.5" width="36" height="11" rx="5.5" fill={LIP_PRESS} visibility="hidden" />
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
