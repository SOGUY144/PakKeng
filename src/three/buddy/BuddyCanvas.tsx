import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { lowerAutoTier, publishGfxStats, reportGfxFailure, type Tier } from "../gfx";
import { KitProvider } from "../KitProvider";
import { Lights } from "../parts";
import type { BuddyController } from "./buddyController";
import { BUDDY_LOOKS, buddyFraming, roomyShot, type BuddyShot, type BuddyWho } from "./buddyLook";
import { TalkingBuddy } from "./TalkingBuddy";

/**
 * Canvas ของ “เพื่อนพูดเก่ง” (chunk แยก โหลดเมื่อเปิด #/buddy เท่านั้น) — ระดับคุณภาพตาม gfx.ts:
 * low = ไม่มีเงา ไม่มี antialias dpr 1 อนุภาคน้อยลง · ช้าต่อเนื่อง 3 วินาที → ลดระดับเอง (โหมดอัตโนมัติ)
 */
const MAX_DPR: Record<Tier, number> = { high: 2, medium: 1.5, low: 1 };

/** Steps the controller once per rendered frame (first in the tree, so the face and effects read this frame's values). */
function Driver({ ctl }: { ctl: BuddyController }) {
  useFrame((_, dt) => {
    ctl.tick(dt, performance.now());
  });
  return null;
}

const FOV = 30;
/** Slightly from above, like a child looking at a friend standing next to them. */
const VIEW_DIR = new THREE.Vector3(0, 0.1, 1).normalize();

/** Whole buddy in view, a little left of centre, open space on the right for the air (buddyFraming, tested). */
function BuddyCamera({ shot, roomy }: { shot: BuddyShot; roomy: boolean }) {
  const get = useThree((s) => s.get);
  const w = useThree((s) => s.size.width);
  const h = useThree((s) => s.size.height);
  useLayoutEffect(() => {
    const cam = get().camera as THREE.PerspectiveCamera;
    const aspect = w / Math.max(1, h);
    const f = buddyFraming(roomy ? roomyShot(shot, aspect) : shot, aspect);
    const d = f.height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    cam.fov = FOV;
    cam.position.set(f.x + VIEW_DIR.x * d, f.y + VIEW_DIR.y * d, VIEW_DIR.z * d);
    cam.lookAt(f.x, f.y, 0);
    cam.updateProjectionMatrix();
  }, [get, w, h, shot, roomy]);
  return null;
}

/** Frame rate → demo tools; steps the auto quality tier down after 3 slow seconds (same rule as the game scenes). */
function Probe({ tier }: { tier: Tier }) {
  const gl = useThree((s) => s.gl);
  const acc = useRef({ frames: 0, time: 0, slow: 0, start: 0 });
  useFrame((_, dt) => {
    const a = acc.current;
    if (!a.start) a.start = performance.now();
    if (dt > 0.25 || document.visibilityState !== "visible") {
      a.frames = 0;
      a.time = 0;
      return;
    }
    a.frames += 1;
    a.time += dt;
    if (a.time < 1) return;
    const fps = a.frames / a.time;
    const info = gl.info.render;
    publishGfxStats({ fps: Math.round(fps), calls: info.calls, triangles: info.triangles, dpr: gl.getPixelRatio(), tier });
    a.slow = performance.now() - a.start > 4000 && fps < 40 ? a.slow + 1 : 0;
    if (a.slow >= 3) {
      a.slow = 0;
      lowerAutoTier();
    }
    a.frames = 0;
    a.time = 0;
  });
  return null;
}

export interface BuddyCanvasProps {
  ctl: BuddyController;
  who: BuddyWho;
  tier: Tier;
  active: boolean;
  /** Leave room above the ears (roomyShot). */
  roomy?: boolean;
}

export default function BuddyCanvas({ ctl, who, tier, active, roomy = false }: BuddyCanvasProps) {
  const look = BUDDY_LOOKS[who];
  return (
    <Canvas
      key={tier}
      className="buddy-canvas"
      style={{ position: "absolute", inset: 0 }}
      aria-hidden="true"
      dpr={[1, MAX_DPR[tier]]}
      shadows={tier === "low" ? false : "percentage"}
      flat
      frameloop={active ? "always" : "never"}
      gl={{ antialias: tier !== "low", alpha: true, powerPreference: "default", stencil: false }}
      camera={{ fov: FOV, near: 0.1, far: 40, position: [0, 1.2, 5] }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener(
          "webglcontextlost",
          (e) => {
            e.preventDefault();
            setTimeout(() => {
              if (canvas.isConnected) reportGfxFailure("ฉาก 3D หยุดทำงานกลางคัน (WebGL context lost)");
            }, 0);
          },
          { once: true },
        );
      }}
    >
      <KitProvider tier={tier}>
        <Driver ctl={ctl} />
        <Probe tier={tier} />
        <Lights tier={tier} sun={[-2.5, 5, 6]} box={2.5} intensity={2.3} hemi={1.6} />
        <BuddyCamera shot={look.shot} roomy={roomy} />
        <TalkingBuddy key={who} ctl={ctl} who={who} tier={tier} />
      </KitProvider>
    </Canvas>
  );
}
