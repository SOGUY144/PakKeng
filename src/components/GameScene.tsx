import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import type { SignalKind } from "../data/schema";
import type { CallIssue } from "../logic/call";
import { gameView, type GameMoment } from "../screens/gameView";
import type { PauseReason } from "../screens/useGameRuntime";
import { signalSource, useConnection } from "../signal/mock";
import { LivePipeline } from "../signal/pipeline";
import type { SignalFrame } from "../signal/SignalProcessor";
import type { StageMode } from "../three/gfx";
import { AirCircle } from "./AirPicture";
import { PadRings } from "./BuddyScene";
import { DeviceCard } from "./CallParts";
import { CompareLegend, CompareRow, Sheet } from "./CheckParts";
import { DemoPanel, DemoVoice } from "./DemoPanel";
import { PauseOverlay } from "./GameParts";
import { keepScene, worldIn } from "./lastScene";
import { HapticsSetting } from "./HapticsSetting";
import { Icon, type IconName } from "./Icon";
import { DemoPresets, Fact, type DemoTarget } from "./LessonParts";
import { StageNote } from "./StageNote";
import "../styles/kidhead.css";
import "../styles/lesson.css";
import "../styles/check.css";
import "../styles/gamescene.css";

export interface PadButton {
  label: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
}

export interface Step {
  state: "done" | "skip" | "now" | "next";
  /** For screen readers, e.g. "ลูกที่ 2 เข้าประตู". */
  label: string;
}

export interface GameDone {
  pic?: ReactNode;
  title: string;
  text: string;
  /** The line before the row of stars; null = no stars this round. */
  stars: number;
  actions: PadButton[];
  /** Between the text and the buttons (the tower's next paths). */
  extra?: ReactNode;
}

export interface GameAdult {
  /** The latest usable try, described (never judged here). */
  last?: { nasal: number; goal: number | null; note: string } | null;
  facts?: [string, ReactNode][];
  notes?: ReactNode;
  target: DemoTarget;
  issue?: CallIssue | null;
}

interface GameSceneProps {
  title: string;
  /** This game's own classes and colours on the picture behind everything. */
  stageClass: string;
  stageStyle?: CSSProperties;
  style?: CSSProperties;
  mode: StageMode;
  reduced: boolean;
  frozen?: boolean;
  /** Fills the page: the 3D scene and labels it places itself. */
  scene: ReactNode;
  /** Laid out inside the part the notepad leaves free: the 2D scene, trays, bubbles. */
  over?: ReactNode;
  moment: GameMoment;
  /** Shown as the big word; the moment's word when absent. */
  word?: string;
  steps: Step[];
  /** "ลูกที่ 2" */
  count: string;
  /** Read out for the row of dots. */
  countLabel: string;
  listen: PadButton;
  /** One yellow button instead of the two (next ball, an adult finished speaking). */
  main?: PadButton | null;
  skip?: PadButton | null;
  rt: { paused: PauseReason | null; ended: boolean; pause: (r?: PauseReason) => void; resume: () => void };
  onRetry?: (() => void) | null;
  onRestart: () => void;
  onFinish: () => void;
  onHome: () => void;
  source: SignalKind;
  adult: GameAdult;
  /** The round is over and its card may show. */
  done?: GameDone | null;
}

/** While the adult's sheet is open the round stands still, but the device's state on it stays live. It has its own reader, so the game loses nothing. */
function useStatusFrame(open: boolean): SignalFrame | null {
  const [frame, setFrame] = useState<SignalFrame | null>(null);
  useEffect(() => {
    if (!open) return;
    const pipe = new LivePipeline();
    const read = () => setFrame(pipe.step(signalSource(), performance.now()));
    read();
    const id = setInterval(read, 250);
    return () => clearInterval(id);
  }, [open]);
  return open ? frame : null;
}

/**
 * The play page of all nine games in the look of Home: the scene fills the page, the notepad says whose turn it is, where the
 * air of this word goes and the word itself, and a yellow edge means "speak now". Adults' things are behind their own button.
 * It only draws: the rules, the counting and the saving stay in each game's screen and logic.
 */
export function GameScene(p: GameSceneProps) {
  const { rt } = p;
  const [sheet, setSheet] = useState(false);
  const adultBtn = useRef<HTMLButtonElement>(null);
  const v = gameView(p.moment);
  const word = p.word ?? p.moment.word;
  const done = rt.ended && !sheet && rt.paused === null ? p.done : null;
  const card = !sheet && rt.paused !== null;
  const edge = card || sheet || rt.ended ? null : v.edge;

  // the source can be switched inside the sheet, which starts the round again: it keeps waiting until the sheet closes
  const { paused, ended, pause } = rt;
  useEffect(() => {
    if (sheet && paused === null && !ended) pause("user");
  }, [sheet, paused, ended, pause]);

  // the round's summary goes on in the same place
  useEffect(() => keepScene({ stageClass: p.stageClass, stageStyle: p.stageStyle, style: p.style, world: worldIn(p.scene), flat: p.mode.kind === "3d" ? null : p.over }));

  const openSheet = () => {
    if (!rt.ended) rt.pause("user");
    setSheet(true);
  };
  const closeSheet = () => {
    setSheet(false);
    rt.resume();
    requestAnimationFrame(() => adultBtn.current?.focus());
  };

  return (
    <main className={`scene-b gs${sheet ? " has-sheet" : ""}${p.reduced ? " is-reduced" : ""}`} style={p.style}>
      <div className={`stage stage--world ${p.stageClass}${p.mode.kind === "3d" ? " stage--3d" : ""}${p.frozen ? " is-frozen" : ""} gs__stage`} style={p.stageStyle} inert={card || sheet}>
        {p.scene}
        <div className={`gs__safe${p.mode.kind === "3d" ? "" : " gs__safe--flat"}`}>{p.over}</div>
      </div>
      {edge ? <div className={`gs__edge gs__edge--${edge}`} aria-hidden="true" /> : null}

      <header className="gs__bar" inert={card}>
        {/* one step back: out of the adult's sheet first, then out of the game */}
        {rt.ended && !sheet ? null : (
          <button
            type="button"
            className="scene-b__back"
            onClick={sheet ? closeSheet : () => rt.pause("user")}
            aria-label={sheet ? "ปิดหน้าผู้ใหญ่ กลับไปที่เกม" : "ออกจากเกม (พักเกมไว้ก่อน)"}
          >
            <Icon name="back" size={24} />
          </button>
        )}
        <h1>{p.title}</h1>
        <button ref={adultBtn} type="button" className="scene-b__adult" onClick={sheet ? closeSheet : openSheet} aria-expanded={sheet} aria-label={sheet ? "ปิดหน้าผู้ใหญ่" : p.source === "demo" ? "สำหรับผู้ใหญ่ (โหมดสาธิต)" : "สำหรับผู้ใหญ่"}>
          <span>
            <Icon name="user" size={22} />
          </span>
          <b>ผู้ใหญ่</b>
        </button>
        {rt.ended || sheet ? null : (
          <button type="button" className="scene-b__back" onClick={() => rt.pause("user")} aria-label="พักเกม">
            <Icon name="pause" size={24} />
          </button>
        )}
      </header>

      {sheet ? (
        <AdultSheet p={p} word={word} onClose={closeSheet} onLeave={() => setSheet(false)} />
      ) : done ? (
        <DonePad done={done} />
      ) : (
        <section className={`pad gs__pad gs__pad--${v.strip}`} aria-label="ตาของหนู" inert={card}>
          <PadRings />
          <div className="gs__body">
            <div className={`gs__strip gs__strip--${v.strip}`} role="status">
              <span className="gs__strip-icon" aria-hidden="true">
                <Icon name={v.icon} size={28} />
              </span>
              <span>
                <strong>{v.text}</strong>
                {v.sub ? <small>{v.sub}</small> : null}
              </span>
            </div>
            <AirCircle picture={v.picture} share={1} tone={v.edge ? "listen" : "calm"} label={v.hint ? `ภาพตัวอย่าง ${v.hint}` : "ยิ้ม"} />
            {v.hint ? <p className="gs__chip">{v.hint}</p> : null}
            <p className={`gs__word${word.length > 7 ? " gs__word--long" : word.length > 3 ? " gs__word--m" : ""}`} lang="th">
              {word}
            </p>
            <p className="gs__say">{v.say}</p>
            <div className="gs__buttons">
              {p.main ? (
                <button type="button" className="pad__go" onClick={p.main.onClick} disabled={p.main.disabled}>
                  <Icon name={p.main.icon} size={22} /> {p.main.label}
                </button>
              ) : (
                <div className="lesson-pad__row">
                  <button type="button" onClick={p.listen.onClick} disabled={p.listen.disabled} aria-label={`${p.listen.label} “${word}”`}>
                    <Icon name={p.listen.icon} size={22} /> {p.listen.label}
                  </button>
                  {p.skip ? (
                    <button type="button" onClick={p.skip.onClick} disabled={p.skip.disabled}>
                      <Icon name={p.skip.icon} size={20} /> {p.skip.label}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
            <div className="gs__count">
              <span aria-hidden="true">{p.count}</span>
              <ol aria-label={p.countLabel}>
                {p.steps.map((s, i) => (
                  <li key={i} className={`gs__dot is-${s.state}`}>
                    {s.state === "done" ? <Icon name="check" size={14} /> : null}
                    <span className="sr-only">{s.label}</span>
                  </li>
                ))}
              </ol>
            </div>
            <p className="gs__note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
          </div>
        </section>
      )}

      {p.mode.kind === "2d" ? (
        <div className="gs__stagenote">
          <StageNote mode={p.mode} />
        </div>
      ) : null}
      {p.source === "demo" ? <DemoVoice target={p.adult.target} hidden={card || sheet || rt.ended} /> : null}
      {card && rt.paused ? <PauseOverlay reason={rt.paused} onResume={rt.resume} onRestart={p.onRestart} onFinish={p.onFinish} onHome={p.onHome} /> : null}
    </main>
  );
}

function DonePad({ done }: { done: GameDone }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section className="pad gs__pad gs__pad--done" role="dialog" aria-labelledby="gs-done-title">
      <PadRings />
      <div className="gs__body">
        {done.pic ? (
          <span className="gs__prize" aria-hidden="true">
            {done.pic}
          </span>
        ) : null}
        <h2 id="gs-done-title">{done.title}</h2>
        <p className="gs__say">{done.text}</p>
        {done.stars > 0 ? (
          <p className="gs__stars" role="img" aria-label={`ได้ดาว ${done.stars} ดวง`}>
            {Array.from({ length: done.stars }, (_, i) => (
              <Icon key={i} name="star" size={34} />
            ))}
          </p>
        ) : null}
        {done.extra}
        <div className="gs__buttons gs__buttons--done">
          {done.actions.map((a, i) =>
            i === 0 ? (
              <button key={a.label} ref={ref} type="button" className="pad__go" onClick={a.onClick}>
                {a.label} <Icon name={a.icon} size={22} />
              </button>
            ) : (
              <button key={a.label} type="button" className="gs__plain" onClick={a.onClick}>
                <Icon name={a.icon} size={20} /> {a.label}
              </button>
            ),
          )}
        </div>
        <p className="gs__note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
      </div>
    </section>
  );
}

function AdultSheet({ p, word, onClose, onLeave }: { p: GameSceneProps; word: string; onClose: () => void; onLeave: () => void }) {
  const conn = useConnection();
  const frame = useStatusFrame(true);
  const mock = p.source === "demo";
  const { last, facts, notes, issue = null, target } = p.adult;
  return (
    <div className="gs__sheet">
      <Sheet title={p.title} onClose={onClose}>
        <p className="check-sheet__why">
          {mock ? "โหมดสาธิต · สัญญาณจำลอง (ไม่ใช่ข้อมูลจริง)" : "อุปกรณ์จริง"} · ตอนนี้พักอยู่ ไมค์ไม่ฟัง และไม่มีอะไรถูกนับ
        </p>
        <button type="button" className="pad__go" onClick={onClose}>
          <Icon name="play" size={20} /> {p.rt.ended ? "กลับไปหน้าจบรอบ" : "เล่นต่อ"}
        </button>
        {p.rt.ended ? null : (
          <div className="gs__sheet-row">
            {p.onRetry ? (
              <button
                type="button"
                onClick={() => {
                  p.onRetry?.();
                  onClose();
                }}
              >
                ฟังคำนี้ใหม่
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                onLeave();
                p.onRestart();
              }}
            >
              เริ่มรอบใหม่
            </button>
            <button type="button" onClick={p.onFinish}>
              จบรอบแล้วดูสรุป
            </button>
          </div>
        )}
        <DeviceCard frame={frame} conn={conn} issue={issue} />
        {last ? (
          <div className="check-compare">
            <CompareRow word="ล่าสุด" nasal={last.nasal} goal={last.goal} note={last.note} />
            <CompareLegend goal={last.goal !== null ? "เส้นของแผน" : null} />
          </div>
        ) : null}
        <dl className="lesson-facts">
          <Fact name="คำตอนนี้">{word}</Fact>
          {facts?.map(([name, value]) => (
            <Fact key={name} name={name}>
              {value}
            </Fact>
          ))}
        </dl>
        {notes}
        {mock ? <DemoPresets /> : null}
        {mock ? (
          <details className="check-sheet__source">
            <summary>ปรับสัญญาณจำลองเอง</summary>
            <DemoPanel target={target} hint="ตั้งค่าไว้ก่อนได้ เกมจะเริ่มฟังเมื่อกด “เล่นต่อ” แล้วกดค้างปุ่ม “กดค้างแทนเสียงน้อง” ในหน้าเกม" />
          </details>
        ) : null}
        <section className="gs__shake">
          <h3 className="gs__sheet-title">แรงสั่น</h3>
          <HapticsSetting compact />
        </section>
        <p className="check-sheet__foot">ภาพเอ็กซเรย์เป็นตัวอย่างให้ทำตาม ไม่ใช่ค่าที่วัดได้จากน้อง</p>
        <p className="check-sheet__foot">
          <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE}
        </p>
      </Sheet>
    </div>
  );
}
