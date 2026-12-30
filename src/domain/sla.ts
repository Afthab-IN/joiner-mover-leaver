import type { SlaRule } from './types';

/** Business hours for SLA clocks: Monday to Friday, 08:00 to 17:00 (9 hours a day). */
export const DAY_START = 8;
export const DAY_END = 17;
const HOUR = 3_600_000;

/** Hours before the due time when a running step is flagged "due soon". */
export const DUE_SOON_HOURS = 4;

const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;

const at = (d: Date, hour: number) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, 0, 0, 0));

const nextDay = (d: Date) => new Date(at(d, 0).getTime() + 24 * HOUR);
const prevDay = (d: Date) => new Date(at(d, 0).getTime() - 24 * HOUR);

/** Moves a time forward to the next moment inside business hours (unchanged if already inside). */
export function nextBusinessMoment(iso: string): string {
  let d = new Date(iso);
  for (let i = 0; i < 14; i++) {
    if (isWeekend(d)) {
      d = at(nextDay(d), DAY_START);
      continue;
    }
    const h = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    if (h < DAY_START) return at(d, DAY_START).toISOString();
    if (h >= DAY_END) {
      d = at(nextDay(d), DAY_START);
      continue;
    }
    return d.toISOString();
  }
  return d.toISOString();
}

/**
 * Adds business hours. Time outside business hours does not count, so 2 business hours from Friday
 * 16:00 is Monday 09:00. Negative values count backwards (2 business days before a start date).
 */
export function addBusinessHours(iso: string, hours: number): string {
  if (hours === 0) return iso;
  if (hours > 0) {
    let cur = new Date(nextBusinessMoment(iso));
    let left = hours * HOUR;
    while (left > 0) {
      const end = at(cur, DAY_END).getTime();
      const room = end - cur.getTime();
      if (left <= room) return new Date(cur.getTime() + left).toISOString();
      left -= room;
      cur = new Date(nextBusinessMoment(at(nextDay(cur), DAY_START).toISOString()));
    }
    return cur.toISOString();
  }
  // Backwards: step to the previous business moment, then consume hours.
  let cur = new Date(iso);
  let left = -hours * HOUR;
  for (let guard = 0; guard < 10_000 && left > 0; guard++) {
    if (isWeekend(cur)) {
      cur = at(prevDay(cur), DAY_END);
      continue;
    }
    const h = cur.getUTCHours() + cur.getUTCMinutes() / 60;
    if (h > DAY_END) cur = at(cur, DAY_END);
    if (h <= DAY_START) {
      cur = at(prevDay(cur), DAY_END);
      continue;
    }
    const room = cur.getTime() - at(cur, DAY_START).getTime();
    if (left <= room) return new Date(cur.getTime() - left).toISOString();
    left -= room;
    cur = at(prevDay(cur), DAY_END);
  }
  return cur.toISOString();
}

/** Business hours between two times (negative if `to` is earlier). */
export function businessHoursBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso).getTime();
  const b = new Date(toIso).getTime();
  if (a === b) return 0;
  if (b < a) return -businessHoursBetween(toIso, fromIso);
  let total = 0;
  let cur = new Date(a);
  for (let guard = 0; guard < 5000 && cur.getTime() < b; guard++) {
    if (!isWeekend(cur)) {
      const s = Math.max(cur.getTime(), at(cur, DAY_START).getTime());
      const e = Math.min(b, at(cur, DAY_END).getTime());
      if (e > s) total += e - s;
    }
    cur = nextDay(cur);
  }
  return total / HOUR;
}

/** The start of the effective day: 08:00 on the start date, move date or last day. */
export function effectiveStart(date: string): string {
  return `${date}T${String(DAY_START).padStart(2, '0')}:00:00.000Z`;
}

/** Due time for a step from its rule, the case open time and the effective date. */
export function dueAt(rule: SlaRule, openedAt: string, effectiveDate: string): string {
  const anchor = rule.anchor === 'opened' ? openedAt : effectiveStart(effectiveDate);
  if (rule.clock === 'business') return addBusinessHours(anchor, rule.offsetHours);
  return new Date(new Date(anchor).getTime() + rule.offsetHours * HOUR).toISOString();
}

export type SlaState = 'met' | 'met-late' | 'on-track' | 'due-soon' | 'breached' | 'not-applicable';

export interface SlaStatus {
  state: SlaState;
  due: string;
  /** Milliseconds until due (negative once overdue). For finished steps: due minus completion. */
  marginMs: number;
}

/**
 * SLA state of one step at `now`. A finished step is met or met-late, for good. An open step is
 * breached once `now` passes the due time, and due soon within DUE_SOON_HOURS of it.
 */
export function slaStatus(due: string, now: string, completedAt?: string, skipped = false): SlaStatus {
  const dueMs = new Date(due).getTime();
  if (skipped) return { state: 'not-applicable', due, marginMs: 0 };
  if (completedAt) {
    const margin = dueMs - new Date(completedAt).getTime();
    return { state: margin >= 0 ? 'met' : 'met-late', due, marginMs: margin };
  }
  const margin = dueMs - new Date(now).getTime();
  if (margin < 0) return { state: 'breached', due, marginMs: margin };
  if (margin <= DUE_SOON_HOURS * HOUR) return { state: 'due-soon', due, marginMs: margin };
  return { state: 'on-track', due, marginMs: margin };
}

/** "3h 20m", "2d 4h", "45m". Always positive; the caller says early or late. */
export function formatDuration(ms: number): string {
  const mins = Math.round(Math.abs(ms) / 60_000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h}h ${String(mins % 60).padStart(2, '0')}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
