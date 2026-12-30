import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { useReducedMotion } from "../lib/hooks";
import { motionReduced } from "../lib/motion";
import { navigate } from "../lib/router";
import { tapCue } from "../screens/hapticCue";
import { signalKind, useSignalSource } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import type { PickSpec } from "../three/spec";
import { World3D } from "../three/World3D";
import { PadRings } from "./BuddyScene";
import { Sheet } from "./CheckParts";
import { SourceSwitch } from "./CallParts";
import { HapticsSetting } from "./HapticsSetting";
import { Icon } from "./Icon";
import { DemoPanel } from "./DemoPanel";
import { StageNote } from "./StageNote";
import "../styles/kidhead.css";
import "../styles/lesson.css";
import "../styles/check.css";
import "../styles/gamescene.css";

export interface Choice<T extends string> {
  id: T;
  name: string;
  sub?: string;
  aria: string;
  /** Still picture when the 3D scene is not there. */
  art: ReactNode;
}

interface PickSceneProps<T extends string> {
  title: string;
  ask: string;
  how: string;
  choices: Choice<T>[];
  onPick: (id: T) => void;
  onBack?: () => void;
  world: Pick<PickSpec, "game"> & Partial<Pick<PickSpec, "species" | "outfit" | "opened" | "hail">>;
  /** The oral target the demo tools hover around. */
  threshold: number;
}

/** The page before eight of the games: the whole game world, and the child taps the thing itself (or its name) to choose it. */
export function PickScene<T extends string>({ title, ask, how, choices, onPick, onBack, world, threshold }: PickSceneProps<T>) {
  const [picked, setPicked] = useState<T | null>(null);
  const [sheet, setSheet] = useState(false);
  const [placed, setPlaced] = useState(false);
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  useSignalSource();
  const demo = signalKind() === "demo";
  const list = useRef<HTMLUListElement>(null);
  const adultBtn = useRef<HTMLButtonElement>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });
  // the choice shows for a moment before the page changes
  useEffect(() => {
    if (picked === null) return;
    const id = setTimeout(() => pickRef.current(picked), motionReduced() ? 160 : 420);
    return () => clearTimeout(id);
  }, [picked]);
  // the scene writes where each thing stands into the list; without it the buttons sit in a row with still pictures
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const on = () => setPlaced(true);
    el.addEventListener("placed", on);
    return () => el.removeEventListener("placed", on);
  }, []);
  const is3d = mode.kind === "3d";
  const closeSheet = () => {
    setSheet(false);
    requestAnimationFrame(() => adultBtn.current?.focus());
  };

  return (
    <main className={`scene-b gs gs--pick gs--pick-${world.game}${reduced ? " is-reduced" : ""}`}>
      <div className="gs__stage stage" inert>
        {is3d ? (
          <World3D
            kind="pick"
            tier={mode.tier}
            active={!sheet}
            reduced={reduced}
            game={world.game}
            options={choices.map((c) => c.id).join(",")}
            species={world.species}
            outfit={world.outfit}
            opened={world.opened}
            hail={world.hail}
            listRef={list}
          />
        ) : null}
      </div>
      <header className="gs__bar">
        <button type="button" className="scene-b__back" onClick={sheet ? closeSheet : (onBack ?? (() => navigate("home")))} aria-label={sheet ? "ปิดหน้าผู้ใหญ่" : onBack ? "กลับ" : "กลับหน้าหลัก"}>
          <Icon name="back" size={24} />
        </button>
        <h1>{title}</h1>
        <button ref={adultBtn} type="button" className="scene-b__adult" onClick={sheet ? closeSheet : () => setSheet(true)} aria-expanded={sheet} aria-label={sheet ? "ปิดหน้าผู้ใหญ่" : demo ? "สำหรับผู้ใหญ่ (โหมดสาธิต)" : "สำหรับผู้ใหญ่"}>
          <span>
            <Icon name="user" size={22} />
          </span>
          <b>ผู้ใหญ่</b>
        </button>
      </header>
      <ul ref={list} className={`gs__choices${is3d && placed ? " is-placed" : is3d ? " is-loading" : ""}${picked ? " has-pick" : ""}`} inert={sheet}>
        {choices.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              data-pick={c.id}
              className={`gs__choice${picked === c.id ? " is-picked" : ""}`}
              onClick={() => {
                if (picked === null) tapCue();
                setPicked((v) => v ?? c.id);
              }}
              aria-label={c.aria}
              aria-pressed={picked === c.id}
            >
              <span className="gs__choice-art" aria-hidden="true">
                {c.art}
              </span>
              <span className="gs__choice-label" lang="th">
                {c.name}
                {c.sub ? <small>{c.sub}</small> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {sheet ? (
        <div className="gs__sheet">
          <Sheet
            title={title}
            onClose={closeSheet}
          >
            <p className="check-sheet__why">{demo ? "โหมดสาธิต · สัญญาณจำลอง (ไม่ใช่ข้อมูลจริง)" : "อุปกรณ์จริง"} · ยังไม่เริ่มเล่น จึงยังไม่มีอะไรถูกฟังหรือนับ</p>
            <button type="button" className="pad__go" onClick={closeSheet}>
              กลับไปเลือก
            </button>
            <SourceSwitch />
            <HapticsSetting compact />
            <details className="check-sheet__source">
              <summary>ตัวเลือกสาธิตและภาพ 3D</summary>
              <DemoPanel target={{ kind: "oral", threshold }} />
            </details>
            <p className="check-sheet__foot">
              <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE}
            </p>
          </Sheet>
        </div>
      ) : (
        <section className="pad gs__ask">
          <PadRings />
          <h2>{ask}</h2>
          <p className="gs__ask-how">{how}</p>
          <p className="gs__ask-note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
        </section>
      )}
      {is3d ? null : (
        <div className="gs__stagenote">
          <StageNote mode={mode} />
        </div>
      )}
    </main>
  );
}
