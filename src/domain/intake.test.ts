import { describe, expect, it } from 'vitest';
import { person } from './fixtures';
import { validateIntake, type IntakeForm } from './intake';
import type { Case } from './types';

const base: IntakeForm = {
  type: 'joiner',
  name: 'Mara Ellison',
  personId: '',
  roleId: 'nurse',
  site: 'boone',
  effectiveDate: '2027-01-11',
  termination: 'voluntary',
};
const TODAY = '2026-12-30';
const staff = [person('nurse', 'durham', { id: 'p-1', name: 'Kofi Mensah' })];

describe('validateIntake', () => {
  it('accepts a complete joiner', () => {
    expect(validateIntake(base, staff, [], TODAY)).toEqual({});
  });

  it('needs a full name, role, site and a future weekday', () => {
    const e = validateIntake(
      { ...base, name: 'Mara', roleId: 'base', site: '', effectiveDate: '2027-01-09' },
      staff,
      [],
      TODAY,
    );
    expect(e.name).toMatch(/first and last/);
    expect(e.roleId).toBe('Choose a role.');
    expect(e.site).toBe('Choose a site.');
    expect(e.effectiveDate).toMatch(/weekday/);
  });

  it('rejects past dates, garbage dates and a same-day start', () => {
    expect(validateIntake({ ...base, effectiveDate: '2026-12-29' }, staff, [], TODAY).effectiveDate).toMatch(
      /past/,
    );
    expect(validateIntake({ ...base, effectiveDate: '30/12/2026' }, staff, [], TODAY).effectiveDate).toBe(
      'Enter a date.',
    );
    expect(validateIntake({ ...base, effectiveDate: TODAY }, staff, [], TODAY).effectiveDate).toMatch(
      /no time/,
    );
  });

  it('catches a duplicate name, ignoring case and extra spaces', () => {
    expect(validateIntake({ ...base, name: ' kofi   MENSAH ' }, staff, [], TODAY).name).toMatch(
      /already works here/,
    );
  });

  it('allows a leaver today but not for someone with an open case', () => {
    const f: IntakeForm = { ...base, type: 'leaver', personId: 'p-1', effectiveDate: TODAY };
    expect(validateIntake(f, staff, [], TODAY)).toEqual({});
    const open = { id: 'MV-9', personId: 'p-1' } as Case;
    expect(validateIntake(f, staff, [open], TODAY).personId).toMatch(/already has an open case \(MV-9\)/);
    expect(validateIntake(f, staff, [{ ...open, closedAt: '2026-12-01T10:00:00Z' }], TODAY)).toEqual({});
  });

  it('refuses a mover that changes nothing', () => {
    const f: IntakeForm = { ...base, type: 'mover', personId: 'p-1', roleId: 'nurse', site: 'durham' };
    expect(validateIntake(f, staff, [], TODAY).roleId).toMatch(/nothing would change/);
    expect(validateIntake({ ...f, site: 'boone' }, staff, [], TODAY)).toEqual({});
  });

  it('refuses people who are not active', () => {
    const gone = [person('nurse', 'durham', { id: 'p-2', status: 'departed' })];
    const f: IntakeForm = { ...base, type: 'leaver', personId: 'p-2' };
    expect(validateIntake(f, gone, [], TODAY).personId).toMatch(/not an active employee/);
    expect(validateIntake({ ...f, personId: 'nope' }, gone, [], TODAY).personId).toBe('Choose a person.');
  });
});
