import { LESSON_LIMITS, withFirst } from "../data/lessonPlan";
import type { PlanErrors } from "../data/plan";
import { ladderFor } from "../lesson/curriculum/ladder";
import { getItem, TARGETS } from "../lesson/words/wordBank";

/** The words of the lesson “ครูพาพูด” for one child: which word opens it, and the word bank by consonant. */
export function LessonWordsField({ items, error, onChange }: { items: string[]; error?: PlanErrors["lessonItems"]; onChange: (items: string[]) => void }) {
  const full = items.length >= LESSON_LIMITS.items.max;
  const text = (id: string) => getItem(id)?.text ?? id;
  return (
    <fieldset className="field lesson-words" aria-describedby="lesson-words-hint">
      <legend className="field__label">คำในครูพาพูด</legend>
      <p className="lesson-words__now" lang="th">
        {items.length > 0 ? items.map(text).join(" · ") : "ยังไม่ได้เลือกคำ"}
      </p>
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
      <div className="lesson-words__bank">
        {TARGETS.map((t) => {
          const steps = ladderFor(t, { includeNasal: true });
          const picked = steps.reduce((n, s) => n + s.items.filter((w) => items.includes(w.id)).length, 0);
          return (
            <details key={t}>
              <summary>
                เสียง {t} <small>{picked > 0 ? `เลือก ${picked} คำ` : "ยังไม่เลือก"}</small>
              </summary>
              {steps.map((s) => (
                <div key={s.rung} role="group" aria-label={`เสียง ${t} ขั้น${s.label}`} className="lesson-words__rung">
                  <span className="lesson-words__label">{s.label}</span>
                  <div className="games-field__list">
                    {s.items.map((w) => {
                      const on = items.includes(w.id);
                      return (
                        <label key={w.id} className="check">
                          <input type="checkbox" checked={on} disabled={!on && full} onChange={() => onChange(on ? items.filter((id) => id !== w.id) : [...items, w.id])} />
                          <span lang="th">{w.text}</span>
                          {w.nasal ? <small>· มีเสียงจมูก</small> : null}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </details>
          );
        })}
      </div>
      <span id="lesson-words-hint" className="field__hint">
        เลือกได้ {LESSON_LIMITS.items.max} คำ บทเรียนวนตามลำดับที่เลือก · คำที่มีเสียงจมูกและเสียงเดี่ยว ไม่มีเกณฑ์ค่าอัตโนมัติ ผู้ใหญ่ฟังตัดสิน
      </span>
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}
