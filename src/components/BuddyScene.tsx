import type { ReactNode } from "react";
import type { BuddyController } from "../three/buddy/buddyController";
import { BUDDY_LOOKS } from "../three/buddy/buddyLook";
import { BuddyStage } from "../three/buddy/BuddyStage";
import { Icon } from "./Icon";
// the buddy's own sizes (canvas, 2D picture) live with the buddy prototype, as for the lesson
import "../screens/BuddyLabScreen.css";
import "../styles/kidhead.css";
import "../styles/lesson.css";
import "../styles/check.css";

/** The one friend of the lesson, the check and the listening game. */
export const SCENE_WHO = "bunny" as const;

/**
 * The child's scene in the look of Home: the notepad with rings, and the bunny on Home's island with a round picture or a
 * bubble beside it. Used by the device check (#/calibrate) and the listening game (#/listen). On a phone the island is above
 * the notepad; on a wide screen they stand side by side.
 */
export function BuddyScene(p: {
  ctl: BuddyController;
  active: boolean;
  reduced: boolean;
  title: string;
  onBack: () => void;
  middle?: ReactNode;
  right: ReactNode;
  /** Beside the bunny: the round picture, or a <BuddyBubble>. */
  beside: ReactNode;
  /** What the bunny says, read out by screen readers when it changes. */
  say: string | null;
  /** The child's notepad. */
  pad: ReactNode;
  /** A small card for the adult over the island or the foot of the notepad; the child can go on without it. */
  slip?: ReactNode;
  /** The adult's sheet: takes the notepad's place until it is answered. */
  sheet?: ReactNode;
  /** The header cannot be reached either (pause, the adult's own sheet). */
  modal?: boolean;
  /** While the adult's sheet is open the arrow goes back one step: it closes the sheet, it does not leave the page. */
  onCloseSheet?: () => void;
  /** A wider notepad (picture cards). */
  wide?: boolean;
  children?: ReactNode;
}) {
  const adult = Boolean(p.sheet);
  return (
    <main className={`scene-b${adult ? " has-sheet" : ""}${adult && p.modal ? " is-modal" : ""}${p.wide || adult ? " is-wide" : ""}${p.reduced ? " is-reduced" : ""}`}>
      <header className="scene-b__bar" inert={p.modal && !p.onCloseSheet}>
        <button type="button" className="scene-b__back" onClick={p.onCloseSheet ?? p.onBack} aria-label={p.onCloseSheet ? "ปิดหน้าผู้ใหญ่" : "กลับหน้าหลัก"}>
          <Icon name="back" size={24} />
        </button>
        <h1>{p.title}</h1>
        {p.middle}
        {p.right}
      </header>
      <p className="sr-only" role="status" aria-live="polite">
        {p.say ? `${BUDDY_LOOKS[SCENE_WHO].name}: ${p.say}` : ""}
      </p>
      <div className="scene-b__main">
        <section className="scene-b__stage" aria-label={`${BUDDY_LOOKS[SCENE_WHO].name} อยู่ข้างหนู`} inert={p.modal || adult}>
          <div className="scene-b__isle">
            <img className="scene-b__ground" src={`${import.meta.env.BASE_URL}renders/home-island-wide.webp`} alt="" draggable={false} />
            <div className="scene-b__buddy">
              <BuddyStage ctl={p.ctl} who={SCENE_WHO} force2d={false} active={p.active} roomy />
            </div>
            <div className="scene-b__beside">{p.beside}</div>
          </div>
        </section>
        {p.sheet ?? (
          <section className="pad scene-pad" aria-label={p.title} inert={p.modal}>
            <PadRings />
            {p.pad}
          </section>
        )}
        {adult ? null : p.slip}
      </div>
      {p.children}
    </main>
  );
}

export function PadRings() {
  return (
    <span className="pad__rings" aria-hidden="true">
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} />
      ))}
    </span>
  );
}

/** A white speech bubble beside the bunny. */
export function BuddyBubble({ children }: { children: ReactNode }) {
  return <div className="scene-b__bubble">{children}</div>;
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
