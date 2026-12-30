import { JOB_ROLES } from './catalog';
import { isWeekendDate } from './dates';
import type { Case, CaseType, Person, SiteId } from './types';

export interface IntakeForm {
  type: CaseType;
  name: string;
  personId: string;
  roleId: string;
  site: SiteId | '';
  effectiveDate: string;
  termination: 'voluntary' | 'involuntary';
}

export type IntakeErrors = Partial<Record<keyof IntakeForm, string>>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks a new case request before anything is created. `today` is the demo clock's date.
 * One open case per person at a time: a second one would fight over the same access.
 */
export function validateIntake(
  f: IntakeForm,
  people: readonly Person[],
  cases: readonly Case[],
  today: string,
): IntakeErrors {
  const e: IntakeErrors = {};
  const roles = new Set(JOB_ROLES.map((r) => r.id));

  if (!DATE.test(f.effectiveDate) || Number.isNaN(new Date(`${f.effectiveDate}T00:00:00Z`).getTime())) {
    e.effectiveDate = 'Enter a date.';
  } else if (isWeekendDate(f.effectiveDate)) {
    e.effectiveDate = 'Pick a weekday. SLA clocks run on business days.';
  } else if (f.effectiveDate < today) {
    e.effectiveDate = 'The date cannot be in the past.';
  }

  if (f.type === 'joiner') {
    const name = f.name.trim().replace(/\s+/g, ' ');
    if (name.length < 3 || !name.includes(' ')) e.name = 'Enter a first and last name.';
    else if (people.some((p) => p.name.toLowerCase() === name.toLowerCase() && p.status !== 'departed')) {
      e.name = 'Someone with this name already works here. Add a middle initial.';
    }
    if (!roles.has(f.roleId)) e.roleId = 'Choose a role.';
    if (!f.site) e.site = 'Choose a site.';
    if (!e.effectiveDate && f.effectiveDate === today)
      e.effectiveDate = 'A start date today leaves no time to provision access.';
    return e;
  }

  const person = people.find((p) => p.id === f.personId);
  if (!person) {
    e.personId = 'Choose a person.';
    return e;
  }
  if (person.status !== 'active') e.personId = `${person.name} is not an active employee.`;
  const busy = cases.find((c) => c.personId === person.id && !c.closedAt);
  if (busy) e.personId = `${person.name} already has an open case (${busy.id}). Finish it first.`;

  if (f.type === 'mover') {
    if (!roles.has(f.roleId)) e.roleId = 'Choose the new role.';
    if (!f.site) e.site = 'Choose the new site.';
    if (!e.roleId && !e.site && f.roleId === person.roleId && f.site === person.site) {
      e.roleId = 'Same role and site as today: nothing would change.';
    }
  }
  return e;
}
