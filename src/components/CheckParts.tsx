import { useEffect, useRef, type ReactNode } from "react";
import type { CheckAdvice, CheckScene, StepMark } from "../signal/check/checkScene";
import { DEMO_CHECKS, type DemoCheck } from "../signal/check/demoChecks";
import { BaffleDiagram } from "./Art";
import { PadRings } from "./BuddyScene";
import { FriendPicture, SourceSwitch } from "./CallParts";
import { Icon } from "./Icon";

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
  { icon: "mouth", label: "พูด ปา ปา" },
];
const MARK: Record<StepMark, string> = { done: "เสร็จแล้ว", now: "กำลังทำ", todo: "ยังไม่ถึง" };

export function CheckSteps({ marks }: { marks: CheckScene["steps"] }) {
  return (
    <ol className="check-steps" aria-label="ขั้นก่อนเล่น">
      {STEP.map((s, i) => (
        <li key={s.icon} className={`is-${marks[i]}`} aria-current={marks[i] === "now" ? "step" : undefined}>
          <span className="check-steps__dot" aria-hidden="true">
            <Icon name={marks[i] === "done" ? "check" : s.icon} size={22} />
          </span>
          <span>
            {s.label}
            <span className="sr-only"> {MARK[marks[i]]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A sheet for the adult. Focus moves into it when it opens. */
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose?: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  // Escape closes it wherever the focus is (a button that was just switched off drops it)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current?.();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <section
      className="pad check-sheet"
      role="dialog"
      aria-labelledby="check-sheet-title"
    >
      <PadRings />
      <p className="check-sheet__tag">
        <Icon name="user" size={18} /> สำหรับผู้ใหญ่
      </p>
      <h2 id="check-sheet-title" ref={ref} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function CompareRow({ word, nasal, goal, note }: { word: string; nasal: number; goal: number | null; note: string }) {
  return (
    <div className="check-compare__row">
      <b lang="th">{word}</b>
      <span className={`check-compare__bar${goal === null ? " check-compare__bar--free" : ""}`} style={{ ["--oral" as string]: `${100 - nasal}%`, ["--goal" as string]: `${100 - (goal ?? 0)}%` }} />
      <small>{note}</small>
    </div>
  );
}

export function CompareLegend({ goal }: { goal: string | null }) {
  return (
    <div className="check-compare__legend">
      <span>
        <i className="is-oral" /> ออกปาก
      </span>
      <span>
        <i className="is-nasal" /> ออกจมูก
      </span>
      {goal ? (
        <span>
          <i className="is-goal" /> {goal}
        </span>
      ) : null}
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
          <CompareRow word="มมม" nasal={c.hum} goal={c.humGoal} note={`ควรออกจมูกมาก · ได้ออกจมูก ${c.hum}%`} />
          <CompareRow word="ปาปา" nasal={c.papa} goal={c.papaGoal} note={`ควรออกปากมาก · ได้ออกจมูก ${c.papa}%`} />
          <CompareLegend goal="ค่าที่ควรได้ประมาณนี้" />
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
    <Sheet title="เช็กเครื่องก่อนเล่น" onClose={onClose}>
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
      <button type="button" className="pad__go" onClick={onClose}>
        <Icon name="play" size={20} /> เช็กต่อ
      </button>
      <p className="check-sheet__foot">การเช็กนี้ดูว่าเครื่องแยกเสียงจมูกกับเสียงปากได้หรือยัง ไม่ใช่การตรวจหรือให้คะแนนน้อง</p>
    </Sheet>
  );
}
