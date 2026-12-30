import { describe, expect, it } from "vitest";
import { World3D } from "../three/World3D";
import { gameOfStage, keepScene, lastSceneOf, worldIn } from "./lastScene";

const world = <World3D kind="celebrate" game="kick" outfit="" tier="low" active={false} reduced />;

describe("the scene a summary takes over from its game", () => {
  it("finds the 3D scene on its own or beside a label", () => {
    expect(worldIn(world)?.kind).toBe("celebrate");
    expect(
      worldIn(
        <>
          {world}
          <span>ประภาคาร</span>
        </>,
      )?.kind,
    ).toBe("celebrate");
    expect(worldIn(<p>หืม?</p>)).toBeNull();
    expect(worldIn(null)).toBeNull();
  });
  it("belongs to one game only", () => {
    expect(gameOfStage("stage--balloon stage--trip")).toBe("balloon");
    expect(gameOfStage("stage--gate is-open")).toBe("gate");
    keepScene({ stageClass: "stage--kick", world: null, flat: null });
    expect(lastSceneOf("kick")).not.toBeNull();
    expect(lastSceneOf("frog")).toBeNull();
  });
});
