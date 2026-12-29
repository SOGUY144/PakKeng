import { useState } from "react";
import { Icon } from "./Icon";
import { LESSON_LIMITS, withFirst } from "../data/lessonPlan";
import type { PlanErrors } from "../data/plan";
import { ladderFor } from "../lesson/curriculum/ladder";
import { getItem, TARGETS } from "../lesson/words/wordBank";

/** The words of the lesson “ครูพาพูด” for one child: which word opens it, and the word bank by consonant. */
export function LessonWordsField({ items, error, onChange }: { items: string[]; error?: PlanErrors["lessonItems"]; onChange: (items: string[]) => void }) {
  const full = items.length >= LESSON_LIMITS.items.max;
  const text = (id: string) => getItem(id)?.text ?? id;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <fieldset className="field lesson-words" aria-describedby="lesson-words-hint">
      <legend className="field__label">คำที่ฝึก</legend>
      <span id="lesson-words-hint" className="field__hint">
        วนตามลำดับที่เลือก ตอนนี้ {items.length} จาก {LESSON_LIMITS.items.max} คำ
      </span>
      <ul className="chips chips--edit" aria-label="คำที่ฝึก">
        {items.map((id) => (
          <li key={id} className="chip chip--edit">
            <span lang="th">{text(id)}</span>
            <button type="button" className="chip__remove" aria-label={`ลบคำ ${text(id)}`} onClick={() => onChange(items.filter((x) => x !== id))}>
              <Icon name="close" size={16} />
            </button>
          </li>
        ))}
        {items.length === 0 ? <li className="chip chip--empty">ยังไม่ได้เลือกคำ</li> : null}
      </ul>
      <div className="lesson-words__first">
        <label htmlFor="lesson-first" className="field__label">
          คำแรก
        </label>
        <select id="lesson-first" className="select" value={items[0] ?? ""} disabled={items.length === 0} onChange={(e) => onChange(withFirst(items, e.target.value))}>
          {items.length === 0 ? <option value="">–</option> : null}
          {items.map((id) => (
            <option key={id} value={id}>
              {text(id)}
            </option>
          ))}
        </select>
      </div>
      <span className="field__label">เลือกคำตามเสียง</span>
      <span className="field__hint">คำที่มีเสียงจมูกและเสียงเดี่ยว ไม่มีเกณฑ์ค่าอัตโนมัติ ผู้ใหญ่ฟังตัดสิน</span>
      <div className="sounds">
        {TARGETS.map((t) => {
          const picked = ladderFor(t, { includeNasal: true }).reduce((n, s) => n + s.items.filter((w) => items.includes(w.id)).length, 0);
          return (
            <button key={t} type="button" className={`sound${picked > 0 ? " has-words" : ""}`} aria-expanded={open === t} aria-controls="lesson-bank" onClick={() => setOpen(open === t ? null : t)}>
              เสียง {t} {picked > 0 ? <small>{picked} คำ</small> : null}
            </button>
          );
        })}
      </div>
      <div id="lesson-bank" className="lesson-words__bank" hidden={open === null}>
        {TARGETS.filter((t) => t === open).flatMap((t) =>
          ladderFor(t, { includeNasal: true }).map((s) => (
            <div key={s.rung} role="group" aria-label={`เสียง ${t} ขั้น${s.label}`} className="lesson-words__rung">
              <span className="lesson-words__label">{s.label}</span>
              <div className="lesson-words__list">
                {s.items.map((w) => {
                  const on = items.includes(w.id);
                  return (
                    <label key={w.id} className="check">
                      <input type="checkbox" checked={on} disabled={!on && full} onChange={() => onChange(on ? items.filter((id) => id !== w.id) : [...items, w.id])} />
                      <span lang="th">{w.text}</span>
                      {w.nasal ? <small>มีเสียงจมูก</small> : null}
                    </label>
                  );
                })}
              </div>
            </div>
          )),
        )}
      </div>
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}
