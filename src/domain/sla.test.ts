import { describe, expect, it } from 'vitest';
import {
  addBusinessHours,
  businessHoursBetween,
  dueAt,
  effectiveStart,
  formatDuration,
  nextBusinessMoment,
  slaStatus,
} from './sla';

// 2026-12-28 is a Monday; 2027-01-01 a Friday; 2027-01-02 and 03 the weekend.
const MON = '2026-12-28';
const t = (date: string, hhmm: string) => `${date}T${hhmm}:00.000Z`;

describe('nextBusinessMoment', () => {
  it('leaves a time inside business hours alone', () => {
    expect(nextBusinessMoment(t(MON, '10:15'))).toBe(t(MON, '10:15'));
  });
  it('moves early morning to 08:00 and evening to the next morning', () => {
    expect(nextBusinessMoment(t(MON, '06:00'))).toBe(t(MON, '08:00'));
    expect(nextBusinessMoment(t(MON, '17:00'))).toBe(t('2026-12-29', '08:00'));
  });
  it('skips the weekend', () => {
    expect(nextBusinessMoment(t('2027-01-01', '18:30'))).toBe(t('2027-01-04', '08:00'));
    expect(nextBusinessMoment(t('2027-01-02', '11:00'))).toBe(t('2027-01-04', '08:00'));
  });
});

describe('addBusinessHours', () => {
  it('adds within a day', () => {
    expect(addBusinessHours(t(MON, '09:00'), 3)).toBe(t(MON, '12:00'));
  });
  it('lands exactly on 17:00 rather than rolling over', () => {
    expect(addBusinessHours(t(MON, '08:00'), 9)).toBe(t(MON, '17:00'));
  });
  it('carries into the next business day', () => {
    expect(addBusinessHours(t(MON, '16:00'), 2)).toBe(t('2026-12-29', '09:00'));
  });
  it('carries over a weekend: Friday 16:00 plus 2 hours is Monday 09:00', () => {
    expect(addBusinessHours(t('2027-01-01', '16:00'), 2)).toBe(t('2027-01-04', '09:00'));
  });
  it('starts the clock at 08:00 when the anchor is outside hours', () => {
    expect(addBusinessHours(t('2027-01-02', '13:00'), 1)).toBe(t('2027-01-04', '09:00'));
  });
  it('ends five business days (45 hours) at the close of the fifth day, across a weekend', () => {
    expect(addBusinessHours(t('2026-12-30', '08:00'), 45)).toBe(t('2027-01-05', '17:00'));
  });
  it('counts backwards for deadlines before a start date', () => {
    // Two business days before Monday 08:00 is the previous Thursday 08:00.
    expect(addBusinessHours(t('2027-01-04', '08:00'), -18)).toBe(t('2026-12-31', '08:00'));
    expect(addBusinessHours(t(MON, '10:00'), -1)).toBe(t(MON, '09:00'));
    expect(addBusinessHours(t(MON, '09:00'), -2)).toBe(t('2026-12-25', '16:00'));
  });
  it('is the inverse of businessHoursBetween', () => {
    for (const [start, h] of [
      [t(MON, '09:30'), 7],
      [t('2027-01-01', '15:00'), 20],
      [t(MON, '08:00'), 45],
    ] as const) {
      expect(businessHoursBetween(start, addBusinessHours(start, h))).toBeCloseTo(h, 6);
    }
  });
  it('returns the input for zero hours', () => {
    expect(addBusinessHours(t(MON, '20:00'), 0)).toBe(t(MON, '20:00'));
  });
});

describe('businessHoursBetween', () => {
  it('ignores nights and weekends', () => {
    expect(businessHoursBetween(t('2027-01-01', '16:00'), t('2027-01-04', '09:00'))).toBe(2);
  });
  it('is negative when the end is earlier', () => {
    expect(businessHoursBetween(t(MON, '12:00'), t(MON, '10:00'))).toBe(-2);
  });
});

describe('dueAt', () => {
  it('anchors on the effective date at 08:00', () => {
    expect(effectiveStart('2027-01-04')).toBe(t('2027-01-04', '08:00'));
    expect(dueAt({ anchor: 'effective', offsetHours: 4, clock: 'business' }, t(MON, '10:00'), '2027-01-04')).toBe(
      t('2027-01-04', '12:00'),
    );
  });
  it('uses calendar hours for a same-day access cut (17:00 on the last day)', () => {
    expect(dueAt({ anchor: 'effective', offsetHours: 9, clock: 'calendar' }, t(MON, '10:00'), '2027-01-01')).toBe(
      t('2027-01-01', '17:00'),
    );
  });
  it('runs a calendar clock through the night for involuntary exits', () => {
    expect(dueAt({ anchor: 'opened', offsetHours: 1, clock: 'calendar' }, t(MON, '16:45'), MON)).toBe(
      t(MON, '17:45'),
    );
  });
  it('counts business days before a start date', () => {
    expect(dueAt({ anchor: 'effective', offsetHours: -27, clock: 'business' }, t(MON, '10:00'), '2027-01-04')).toBe(
      t('2026-12-30', '08:00'),
    );
  });
});

describe('slaStatus', () => {
  const due = t(MON, '17:00');
  it('is on track with plenty of time left', () => {
    expect(slaStatus(due, t(MON, '09:00')).state).toBe('on-track');
  });
  it('is due soon inside the last four hours, inclusive', () => {
    expect(slaStatus(due, t(MON, '13:00')).state).toBe('due-soon');
    expect(slaStatus(due, t(MON, '12:59')).state).toBe('on-track');
  });
  it('is not breached at the due minute, breached one minute later', () => {
    expect(slaStatus(due, due).state).toBe('due-soon');
    const late = slaStatus(due, t(MON, '17:01'));
    expect(late.state).toBe('breached');
    expect(late.marginMs).toBe(-60_000);
  });
  it('judges finished steps by completion time, whatever the clock says now', () => {
    expect(slaStatus(due, t('2027-02-01', '00:00'), t(MON, '16:59')).state).toBe('met');
    const late = slaStatus(due, t(MON, '18:00'), t(MON, '17:20'));
    expect(late.state).toBe('met-late');
    expect(late.marginMs).toBe(-20 * 60_000);
  });
  it('treats skipped steps as not applicable', () => {
    expect(slaStatus(due, t('2027-02-01', '00:00'), undefined, true).state).toBe('not-applicable');
  });
});

describe('formatDuration', () => {
  it('formats minutes, hours and days', () => {
    expect(formatDuration(45 * 60_000)).toBe('45m');
    expect(formatDuration(-(3 * 60 + 5) * 60_000)).toBe('3h 05m');
    expect(formatDuration((50 * 60) * 60_000)).toBe('2d 2h');
  });
});
