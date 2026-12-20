/** Monday 00:00 (local time) of the week `d` is in — the week of the weekly summary and of practiceDaysThisWeek. */
export function mondayOf(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

/** The Monday after the week of `d` (exclusive end of that week). */
export function nextMondayOf(d: Date): Date {
  const out = mondayOf(d);
  out.setDate(out.getDate() + 7);
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day "YYYY-MM-DD". */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
