import { useEffect, useRef, type ReactNode } from "react";
import type { CheckAdvice, CheckScene, StepMark } from "../signal/check/checkScene";
import { DEMO_CHECKS, type DemoCheck } from "../signal/check/demoChecks";
import { BaffleDiagram } from "./Art";
import { FriendPicture, SourceSwitch } from "./CallParts";
import { Icon } from "./Icon";

const INK = "#6b3446";

/** The picture in the bubble: what to do, for a child who does not read yet (drawn as in mockup B). */
export function CheckPicture({ id }: { id: CheckScene["id"] }) {
  switch (id) {
    case "silence":
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M26 58c7-8 15-9 24-5 9-4 17-3 24 5-6 10-14 15-24 15S32 68 26 58z" fill="#f3a9bd" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <rect x="43" y="18" width="14" height="56" rx="7" fill="#f6f0d2" stroke="#b9ab78" strokeWidth="4" />
        </svg>
      );
    case "hum":
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M50 22c-4 11-9 19-14 27-3 5 1 10 6 10h16c5 0 9-5 6-10-5-8-10-16-14-27z" fill="#ffd9c4" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M30 26a26 26 0 0 0 0 30M20 20a38 38 0 0 0 0 42M70 26a26 26 0 0 1 0 30M80 20a38 38 0 0 1 0 42" fill="none" stroke="var(--air-nose-line)" strokeWidth="5" strokeLinecap="round" />
          <path d="M36 80q14 5 28 0" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
    case "papa":
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <ellipse cx="34" cy="50" rx="16" ry="18" fill="#5b2438" />
          <ellipse cx="34" cy="60" rx="9" ry="5" fill="#ff9fb4" />
          <path d="M54 42c12-4 20 3 30-1M54 58c12 4 20-2 30 2" fill="none" stroke="var(--air-mouth-line)" strokeWidth="6" strokeLinecap="round" />
          <circle cx="88" cy="50" r="8" fill="var(--air-mouth)" stroke="var(--air-mouth-line)" strokeWidth="3" />
        </svg>
      );
    case "noisy":
      return <Icon name="ear" size={64} />;
    case "ok":
      return <Icon name="check" size={64} />;
    default:
      return <Icon name="clock" size={60} />;
  }
}

/** Three of the listening game's pictures (the same ones the game shows). */
export function ListenPreview() {
  return (
    <span className="scene-b__preview" aria-hidden="true">
      <span>
        <FriendPicture id="crab" word="ปู" />
      </span>
      <span>
        <FriendPicture id="bird" word="นก" />
      </span>
      <span>
        <FriendPicture id="fish" word="ปลา" />
      </span>
    </span>
  );
}

const STEP: { icon: string; label: string }[] = [
  { icon: "ear", label: "เงียบ" },
  { icon: "nose", label: "ฮัม มมม" },
  { icon: "mouth", label: "พูด ปาปา" },
  { icon: "play", label: "ไปเรียน" },
];
const MARK: Record<StepMark, string> = { done: "เสร็จแล้ว", now: "กำลังทำ", todo: "ยังไม่ถึง" };

export function CheckSteps({ marks }: { marks: CheckScene["steps"] }) {
  return (
    <ol className="check-steps" aria-label="ขั้นก่อนเล่น">
      {STEP.map((s, i) => (
        <li key={s.icon} className={`is-${marks[i]}`} aria-current={marks[i] === "now" ? "step" : undefined}>
          <span className="check-steps__dot" role="img" aria-label={`${s.label} · ${MARK[marks[i]]}`}>
            <Icon name={marks[i] === "done" ? "check" : s.icon} size={20} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The big circle: a 3-2-1 countdown, or the step's icon with the time left around it. */
export function CheckCircle({ scene, share }: { scene: CheckScene; share: number | null }) {
  const icon = scene.id === "noisy" ? "refresh" : scene.id === "waiting" ? "clock" : scene.tone === "listen" ? (scene.id === "hum" ? "nose" : "mouth") : "ear";
  return (
    <div className={`check-circle check-circle--${scene.tone}`} role="timer" aria-label={scene.count !== null ? `เหลือ ${scene.count} วินาที` : scene.label}>
      <svg className="check-circle__ring" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="check-circle__track" cx="50" cy="50" r="46" />
        {share !== null ? <circle className="check-circle__left" cx="50" cy="50" r="46" strokeDasharray={`${Math.max(0, share) * 289} 289`} /> : null}
      </svg>
      {scene.count !== null ? <span className="check-circle__num">{scene.count}</span> : <Icon name={icon} size={50} />}
    </div>
  );
}

/** A sheet for the adult. Focus moves into it when it opens. */
function Sheet({ title, modal, children, onClose }: { title: string; modal?: boolean; children: ReactNode; onClose?: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      className="check-sheet"
      role="dialog"
      aria-modal={modal}
      aria-labelledby="check-sheet-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose?.();
      }}
    >
      <span className="check-sheet__grab" aria-hidden="true" />
      <p className="check-sheet__tag">
        <Icon name="user" size={14} /> สำหรับผู้ใหญ่
      </p>
      <h2 id="check-sheet-title" ref={ref} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function CompareRow({ word, nasal, goal, note }: { word: string; nasal: number; goal: number; note: string }) {
  return (
    <div className="check-compare__row">
      <b lang="th">{word}</b>
      <span className="check-compare__bar" style={{ ["--oral" as string]: `${100 - nasal}%`, ["--goal" as string]: `${100 - goal}%` }} />
      <small>{note}</small>
    </div>
  );
}

function RefitPicture() {
  return (
    <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <path d="M18 50V36c-6-3-8-9-7-15 2-9 10-14 19-13 8 1 14 7 15 14l5 7c1 2 0 3-2 3h-3v6c0 3-2 5-5 5h-6v7" fill="#f4dccb" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M46 33h14" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="28" r="3.5" fill="var(--nasal)" />
      <circle cx="56" cy="38" r="3.5" fill="var(--oral)" />
      <path d="M8 14a10 10 0 0 1 14-6M8 14l-1-6M8 14l6 1" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** The device is not ready: the adult chooses between trying again and the listening game. */
export function AdviceSheet({ advice, onRetry, onListen }: { advice: CheckAdvice; onRetry: () => void; onListen: () => void }) {
  const c = advice.compare;
  const refit = advice.retry.title === "ลองใส่เครื่องใหม่";
  const nose = advice.listen.title.includes("คัดจมูก");
  return (
    <Sheet title={advice.title}>
      <p className="check-sheet__why">{advice.reason}</p>
      {c ? (
        <div className="check-compare" role="img" aria-label={`มมม ควรออกจมูกมาก ได้ออกจมูก ${c.hum}% · ปาปา ควรออกปากมาก ได้ออกจมูก ${c.papa}%`}>
          <CompareRow word="มมม" nasal={c.hum} goal={c.humGoal} note="ควรออกจมูกมาก" />
          <CompareRow word="ปาปา" nasal={c.papa} goal={c.papaGoal} note="ควรออกปากมาก" />
          <div className="check-compare__legend">
            <span>
              <i className="is-oral" /> ออกปาก
            </span>
            <span>
              <i className="is-nasal" /> ออกจมูก
            </span>
            <span>
              <i className="is-goal" /> ค่าที่ควรได้ประมาณนี้
            </span>
          </div>
        </div>
      ) : null}
      <button type="button" className="check-option check-option--main" onClick={onRetry}>
        <span className="check-option__pic" aria-hidden="true">
          {refit ? <RefitPicture /> : <Icon name="refresh" size={32} />}
        </span>
        <span>
          <b>{advice.retry.title}</b>
          <small>{advice.retry.sub}</small>
        </span>
        <Icon name="next" size={20} />
      </button>
      <button type="button" className="check-option" onClick={onListen}>
        <span className="check-option__pic" aria-hidden="true">
          <Icon name={nose ? "tissue" : "ear"} size={34} />
        </span>
        <span>
          <b>{advice.listen.title}</b>
          <small>{advice.listen.sub}</small>
        </span>
        <Icon name="next" size={20} />
      </button>
      <p className="check-sheet__foot">{advice.foot}</p>
    </Sheet>
  );
}

/** Behind the adult button: how to fit the device, which source is on, and (demo only) which result to show. */
export function AdultSheet({ mock, demo, onDemo, onClose }: { mock: boolean; demo: DemoCheck; onDemo: (d: DemoCheck) => void; onClose: () => void }) {
  return (
    <Sheet title="เช็กเครื่องก่อนเล่น" modal onClose={onClose}>
      <p className="check-sheet__why">{mock ? "โหมดสาธิต · สัญญาณจำลอง (ไม่ใช่ข้อมูลจริง)" : "อุปกรณ์จริง"} · ตอนนี้พักอยู่ ไม่มีอะไรถูกนับ</p>
      <BaffleDiagram />
      <ul className="check-sheet__tips">
        <li>แผ่นกั้นแนบใต้จมูก ไมค์บนด้านจมูก ไมค์ล่างด้านปาก</li>
        <li>นั่งในที่เงียบ ปิดทีวีหรือพัดลมถ้าทำได้</li>
        <li>ฮัมและพูดด้วยเสียงปกติ ไม่ต้องออกแรง</li>
      </ul>
      {mock ? (
        <div className="check-demo">
          <span className="check-demo__label" id="check-demo-label">
            เดโม: ให้ผลเช็กออกมาเป็น
          </span>
          <div className="seg seg--wrap" role="group" aria-labelledby="check-demo-label">
            {DEMO_CHECKS.map((d) => (
              <button key={d.id} type="button" className="seg__btn" aria-pressed={demo === d.id} onClick={() => onDemo(d.id)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <details className="check-sheet__source">
        <summary>เปลี่ยนแหล่งสัญญาณ</summary>
        <SourceSwitch />
      </details>
      <button type="button" className="btn btn--primary btn--block" onClick={onClose}>
        <Icon name="play" size={20} /> เช็กต่อ
      </button>
      <p className="check-sheet__foot">การเช็กนี้ดูว่าเครื่องแยกเสียงจมูกกับเสียงปากได้หรือยัง ไม่ใช่การตรวจหรือให้คะแนนน้อง</p>
    </Sheet>
  );
}
