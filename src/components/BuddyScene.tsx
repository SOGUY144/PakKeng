import type { ReactNode } from "react";
import type { BuddyController } from "../three/buddy/buddyController";
import { BUDDY_LOOKS } from "../three/buddy/buddyLook";
import { BuddyStage } from "../three/buddy/BuddyStage";
import { Icon } from "./Icon";
// the buddy's own sizes (canvas, 2D picture) live with the buddy prototype, as for the lesson
import "../screens/BuddyLabScreen.css";
import "../styles/check.css";

/** The one friend of the lesson, the check and the listening game. */
export const SCENE_WHO = "bunny" as const;

/**
 * The child's scene of mockup B: round buttons on top, the bunny on its rug with a speech bubble, and the dock below.
 * Used by the device check (#/calibrate) and the listening game (#/listen), so the bunny stands in the same place.
 */
export function BuddyScene(p: {
  ctl: BuddyController;
  active: boolean;
  reduced: boolean;
  title: string;
  onBack: () => void;
  middle: ReactNode;
  right: ReactNode;
  bubble: ReactNode;
  dock: ReactNode;
  /** The adult's sheet: covers the dock on a phone, stands beside the bunny on a computer. */
  sheet?: ReactNode;
  /** The sheet needs an answer before anything else: the rest cannot be reached. */
  modal?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className={`scene-b${p.sheet ? " has-sheet" : ""}${p.reduced ? " is-reduced" : ""}`}>
      <h1 className="sr-only">{p.title}</h1>
      <header className="scene-b__bar" inert={p.modal}>
        <button type="button" className="world-btn" onClick={p.onBack} aria-label="กลับหน้าหลัก">
          <Icon name="back" size={22} />
        </button>
        {p.middle}
        {p.right}
      </header>
      <div className="scene-b__main">
        <section className="scene-b__stage" aria-label={`${BUDDY_LOOKS[SCENE_WHO].name} อยู่ข้างหนู`} inert={Boolean(p.sheet)}>
          <span className="scene-b__cloud scene-b__cloud--a" aria-hidden="true" />
          <span className="scene-b__cloud scene-b__cloud--b" aria-hidden="true" />
          <div className="scene-b__buddy">
            <BuddyStage ctl={p.ctl} who={SCENE_WHO} force2d={false} active={p.active} roomy />
          </div>
          <div className="scene-b__bubble">{p.bubble}</div>
        </section>
        <footer className="scene-b__dock" inert={Boolean(p.sheet)}>
          {p.dock}
        </footer>
        {p.sheet ? (
          <>
            <span className="scene-b__scrim" aria-hidden="true" />
            {p.sheet}
          </>
        ) : null}
      </div>
      {p.children}
    </main>
  );
}

/** What the bunny says, for eyes and screen readers. */
export function BuddySays({ text }: { text: string | null }) {
  return (
    <p className="scene-b__say" role="status" aria-live="polite">
      {text ? (
        <>
          <Icon name="speaker" size={14} />
          <span>
            <b>{BUDDY_LOOKS[SCENE_WHO].name}:</b> “{text}”
          </span>
        </>
      ) : null}
    </p>
  );
}

/** Same words and buttons as the lesson's pause: nothing is listened to and nothing is counted. */
export function PauseCard({ note, onResume, onHome }: { note: string; onResume: () => void; onHome: () => void }) {
  return (
    <div className="lesson-overlay" role="dialog" aria-modal="true" aria-labelledby="scene-pause-title">
      <div className="lesson-overlay__card">
        <h2 id="scene-pause-title">พักก่อนนะ</h2>
        <p>{note}</p>
        <div className="lesson-overlay__row">
          <button type="button" className="btn btn--primary" onClick={onResume} autoFocus>
            <Icon name="play" size={20} /> เล่นต่อ
          </button>
          <button type="button" className="btn btn--ghost" onClick={onHome}>
            กลับหน้าแรก
          </button>
        </div>
      </div>
    </div>
  );
}
