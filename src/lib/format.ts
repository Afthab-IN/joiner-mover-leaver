import { formatDuration, type SlaStatus } from '../domain/sla';

const dt = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});
const d = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const dy = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "Wed, Dec 30, 10:30" on the demo clock. */
export const fmtDateTime = (iso: string) => dt.format(new Date(iso));
/** "Wed, Dec 30" */
export const fmtDay = (date: string) => d.format(new Date(date.length === 10 ? `${date}T12:00:00Z` : date));
export const fmtDayYear = (date: string) =>
  dy.format(new Date(date.length === 10 ? `${date}T12:00:00Z` : date));

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
export const money = (n: number) => usd.format(n);
export const money2 = (n: number) => usd2.format(n);

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export function slaText(s: SlaStatus): string {
  switch (s.state) {
    case 'met':
      return 'Met SLA';
    case 'met-late':
      return `Done ${formatDuration(s.marginMs)} late`;
    case 'breached':
      return `${formatDuration(s.marginMs)} past SLA`;
    case 'due-soon':
      return `Due in ${formatDuration(s.marginMs)}`;
    case 'on-track':
      return `Due in ${formatDuration(s.marginMs)}`;
    default:
      return 'Not needed';
  }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
