import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import type * as THREE from "three";
import { FrameContext, frameOf, insetsFromCss, type Frame } from "./viewFrame";

/**
 * The scene fills the page, but its view is fitted to the part the notepad leaves free. Only the projection shifts: a scene
 * places its camera as before, and .project() already gives the right place on the whole canvas.
 */
export function ViewFrame({ children }: { children: ReactNode }) {
  const canvas = useThree((s) => s.gl.domElement);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const frame = useMemo(() => frameOf(width, height, insetsFromCss(canvas)), [canvas, width, height]);
  return (
    <FrameContext value={frame}>
      <ApplyFrame frame={frame} />
      {children}
    </FrameContext>
  );
}

/** First child, so its effect runs before the scene places the camera. */
function ApplyFrame({ frame }: { frame: Frame | null }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera & { manual?: boolean };
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  useLayoutEffect(() => {
    // manual: the canvas must not put its own aspect back on a resize
    camera.manual = frame !== null;
    if (frame) {
      camera.aspect = frame.width / frame.height;
      camera.setViewOffset(frame.width, frame.height, -frame.x, -frame.y, width, height);
    } else {
      camera.clearViewOffset();
      camera.aspect = width / Math.max(1, height);
    }
    camera.updateProjectionMatrix();
  }, [camera, frame, width, height]);
  return null;
}
