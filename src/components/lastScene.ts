import { Children, isValidElement, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { World3D } from "../three/World3D";

export type WorldProps = ComponentProps<typeof World3D>;

/** The picture a game page had when it was left. Its summary shows the same place, so the child does not land somewhere else. */
export interface LastScene {
  stageClass: string;
  stageStyle?: CSSProperties;
  style?: CSSProperties;
  /** The 3D scene; null when the round was played in 2D. */
  world: WorldProps | null;
  /** The 2D scene. */
  flat: ReactNode;
}

let last: LastScene | null = null;

/** The 3D scene inside what a game draws (it may stand beside a label or a bubble, which belong to the game only). */
export function worldIn(scene: ReactNode): WorldProps | null {
  let found: WorldProps | null = null;
  Children.forEach(scene, (el) => {
    if (found || !isValidElement<{ children?: ReactNode }>(el)) return;
    found = el.type === World3D ? (el.props as WorldProps) : worldIn(el.props.children);
  });
  return found;
}

/** In memory only (this visit): after a reload the summary draws its own picture. */
export function keepScene(s: LastScene): void {
  last = s;
}

export const gameOfStage = (stageClass: string): string | null => /(?:^|\s)stage--([a-z]+)/.exec(stageClass)?.[1] ?? null;

/** The scene just left, only if it is this game's. */
export function lastSceneOf(game: string): LastScene | null {
  return last && gameOfStage(last.stageClass) === game ? last : null;
}
