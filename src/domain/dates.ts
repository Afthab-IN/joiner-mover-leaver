/** Calendar helpers on YYYY-MM-DD strings, all in UTC so results never depend on the viewer's zone. */

const DAY = 86_400_000;

export const toDate = (d: string) => new Date(`${d}T00:00:00.000Z`);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: string, n: number): string {
  return isoDate(new Date(toDate(date).getTime() + n * DAY));
}

export const isWeekendDate = (date: string) => {
  const day = toDate(date).getUTCDay();
  return day === 0 || day === 6;
};

/** Moves by business days (Mon to Fri). From a weekend, +1 is the next Monday. */
export function addBusinessDays(date: string, n: number): string {
  let cur = date;
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  if (left === 0) {
    while (isWeekendDate(cur)) cur = addDays(cur, 1);
    return cur;
  }
  while (left > 0) {
    cur = addDays(cur, step);
    if (!isWeekendDate(cur)) left--;
  }
  return cur;
}

/** Local calendar date of the viewer, used once to anchor the demo. */
export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** `2026-12-30` + `09:15` as an ISO timestamp on the demo clock. */
export const at = (date: string, hhmm: string) => `${date}T${hhmm}:00.000Z`;
