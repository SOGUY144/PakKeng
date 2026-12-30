import { createContext, useContext } from "react";
import { useThree } from "@react-three/fiber";

/** The part of the canvas that nothing covers (CSS px): the notepad and the top bar lie over the rest. */
export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function frameOf(width: number, height: number, i: Insets): Frame | null {
  if (i.left + i.top + i.right + i.bottom === 0) return null;
  const w = width - i.left - i.right;
  const h = height - i.top - i.bottom;
  // a stage too small for its insets: use all of it instead of an empty frame
  return w < 120 || h < 120 ? null : { x: i.left, y: i.top, width: w, height: h };
}

/** Reads --frame-left/top/right/bottom (plain px) that the page's CSS sets on the stage. */
export function insetsFromCss(el: Element): Insets {
  const cs = getComputedStyle(el);
  const px = (side: string) => Number.parseFloat(cs.getPropertyValue(`--frame-${side}`)) || 0;
  return { left: px("left"), top: px("top"), right: px("right"), bottom: px("bottom") };
}

export const FrameContext = createContext<Frame | null>(null);

/** Width / height of the uncovered part: every scene fits its view to this, not to the whole canvas. */
export function useFrameAspect(): number {
  const frame = useContext(FrameContext);
  const canvas = useThree((s) => s.size.width / Math.max(1, s.size.height));
  return frame ? frame.width / frame.height : canvas;
}
