import { Component, lazy, Suspense, type ReactNode } from "react";
import { reportGfxFailure, stageMode, useGfx } from "../gfx";
import { Buddy2D } from "./Buddy2D";
import type { BuddyController } from "./buddyController";
import type { BuddyWho } from "./buddyLook";

// three.js + the buddy scene load in their own chunk, only when #/buddy opens in 3D
const BuddyCanvas = lazy(() => import("./BuddyCanvas"));

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error);
    // the app-wide graphics state then switches every stage (this one too) to its 2D picture
    reportGfxFailure(/webgl|context/i.test(msg) ? "อุปกรณ์นี้สร้างฉาก 3D ไม่ได้" : "โหลดฉาก 3D ไม่สำเร็จ");
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/** The buddy in 3D (quality tier from gfx.ts), or its 2D SVG picture when WebGL is unavailable / failed / chosen. */
export function BuddyStage({ ctl, who, force2d, active, view }: { ctl: BuddyController; who: BuddyWho; force2d: boolean; active: boolean; view: [number, number] }) {
  const mode = stageMode(useGfx());
  if (force2d || mode.kind === "2d") return <Buddy2D ctl={ctl} who={who} active={active} />;
  return (
    <Boundary>
      <Suspense
        fallback={
          <div className="stage3d__loading" role="status">
            <span className="stage3d__spinner" aria-hidden="true" />
            กำลังเตรียมฉาก 3D…
          </div>
        }
      >
        <BuddyCanvas ctl={ctl} who={who} tier={mode.tier} active={active} view={view} />
      </Suspense>
    </Boundary>
  );
}
