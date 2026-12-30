import { seal } from './audit';
import { CATALOG, ROLE_TEMPLATES } from './catalog';
import {
  advanceMigration,
  completeAction,
  completeStep,
  decideApproval,
  failMigration,
  openCase,
  personAfter,
  raiseBlocker,
  startStep,
  toggleChecklist,
  type Ctx,
  type Result,
} from './cases';
import { addBusinessDays, addDays, at } from './dates';
import { createRng } from './prng';
import { resolvedIds } from './templates';
import type { AuditDraft, AuditEvent, Case, CaseType, MigrationStageId, Person, SiteId } from './types';

export const SEED = 20261230;

/** The demo clock starts at 10:30 on the anchor business day. */
export const clockFor = (anchor: string) => at(anchor, '10:30');

/** Anchor day for the demo: today, or the next Monday when today is a weekend. */
export const anchorDay = (today: string) => addBusinessDays(today, 0);

export const CTX: Ctx = { catalog: CATALOG, templates: ROLE_TEMPLATES };

export const IT_TEAM = ['Dana Okafor', 'Marcus Lindqvist', 'Priya Raman'] as const;
export const HR_LEAD = 'Lucia Ferreira';

const FIRST = [
  'Aaliyah',
  'Andre',
  'Beatriz',
  'Bilal',
  'Camille',
  'Chen',
  'Darius',
  'Delphine',
  'Emeka',
  'Esther',
  'Farah',
  'Felipe',
  'Gemma',
  'Hiroshi',
  'Imani',
  'Isaac',
  'Jamal',
  'Joanna',
  'Keisha',
  'Kenji',
  'Layla',
  'Leon',
  'Mariana',
  'Mateo',
  'Nadia',
  'Noah',
  'Olivia',
  'Omar',
  'Paloma',
  'Quentin',
  'Rosa',
  'Rahul',
  'Sade',
  'Santiago',
  'Talia',
  'Theo',
  'Uma',
  'Victor',
  'Wren',
  'Xiomara',
  'Yusuf',
  'Zara',
  'Abigail',
  'Bao',
  'Corinne',
  'Dmitri',
  'Eliana',
  'Femi',
  'Grace',
  'Hector',
  'Ifeoma',
  'Jonah',
  'Kalani',
  'Lorenzo',
  'Mei',
  'Nikhil',
  'Orla',
  'Pedro',
  'Rania',
  'Soren',
  'Tamsin',
  'Valentina',
  'Wesley',
  'Yara',
  'Ayesha',
  'Brendan',
  'Carmen',
  'Desmond',
  'Elif',
  'Gabriel',
  'Hana',
  'Ivy',
  'Jorge',
  'Kofi',
  'Lena',
  'Malik',
  'Nora',
  'Owen',
  'Priyanka',
  'Ruth',
];
const LAST = [
  'Abernathy',
  'Adeyemi',
  'Alvarez',
  'Bergstrom',
  'Bianchi',
  'Caldwell',
  'Castillo',
  'Chowdhury',
  'Dalton',
  'Delacroix',
  'Eriksen',
  'Fairbanks',
  'Farouk',
  'Gallagher',
  'Guzman',
  'Hargrove',
  'Haddad',
  'Iwasaki',
  'Jensen',
  'Kaur',
  'Kowalski',
  'Langston',
  'Lindgren',
  'Mbeki',
  'McAllister',
  'Moreau',
  'Nakamura',
  'Navarro',
  'Oduya',
  'Ortega',
  'Pemberton',
  'Petrova',
  'Quiroga',
  'Rasmussen',
  'Reyes',
  'Sandoval',
  'Schaefer',
  'Sinclair',
  'Takahashi',
  'Thibodeaux',
  'Underwood',
  'Vasquez',
  'Whitaker',
  'Xu',
  'Yamamoto',
  'Zielinski',
  'Bancroft',
  'Coleman',
  'Dubois',
  'Esposito',
  'Fontaine',
  'Greer',
  'Holloway',
  'Ibarra',
  'Jovanovic',
  'Kimura',
  'Lowell',
  'Mensah',
  'Novak',
  'Okonkwo',
  'Prescott',
  'Rahman',
  'Salazar',
  'Tran',
  'Valdez',
  'Winslow',
  'Youssef',
];

/** Staff per clinic site and role (job role id: count). */
const CLINIC_STAFF: Record<Exclude<SiteId, 'remote'>, Record<string, number>> = {
  asheville: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1, 'care-coordinator': 4 },
  charlotte: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1, 'care-coordinator': 3 },
  durham: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1, 'care-coordinator': 3 },
  greenville: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1 },
  knoxville: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1, 'care-coordinator': 2 },
  roanoke: { provider: 2, nurse: 3, ma: 3, 'front-desk': 3, manager: 1 },
  chattanooga: { provider: 2, nurse: 3, ma: 4, 'front-desk': 3, manager: 1 },
  spartanburg: { provider: 2, nurse: 3, ma: 4, 'front-desk': 2, manager: 1 },
  boone: { provider: 1, nurse: 3, ma: 3, 'front-desk': 3, manager: 1 },
};

/** Named people the story refers to. */
const NAMED: { name: string; roleId: string; site: SiteId; title?: string }[] = [
  { name: 'Rebecca Thornbury', roleId: 'executive', site: 'asheville', title: 'CEO' },
  { name: 'Samuel Achebe', roleId: 'executive', site: 'asheville', title: 'Chief Medical Officer' },
  { name: 'Ines Calderon', roleId: 'executive', site: 'remote', title: 'Revenue Cycle Director' },
  { name: 'Graham Pell', roleId: 'executive', site: 'asheville', title: 'Finance Director' },
  { name: 'Naomi Westbrook', roleId: 'executive', site: 'asheville', title: 'Clinical Director' },
  { name: 'Priya Raman', roleId: 'it-technician', site: 'asheville', title: 'IT Manager' },
  { name: 'Dana Okafor', roleId: 'it-technician', site: 'asheville' },
  { name: 'Marcus Lindqvist', roleId: 'it-technician', site: 'asheville' },
  { name: 'Lucia Ferreira', roleId: 'hr-generalist', site: 'asheville', title: 'HR Director' },
  { name: 'Tomasz Wierzbicki', roleId: 'hr-generalist', site: 'asheville' },
  { name: 'Amara Nwosu', roleId: 'hr-generalist', site: 'asheville' },
  { name: 'Hollis Grant', roleId: 'hr-generalist', site: 'charlotte' },
];

export interface SeedData {
  people: Person[];
  cases: Case[];
  audit: AuditEvent[];
  clock: string;
  anchor: string;
}

const emailFor = (name: string) =>
  `${name
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .trim()
    .replace(/\s+/g, '.')}@cedarlinehealth.example`;

/**
 * Builds the demo organisation and a set of open and closed cases by running the real workflow
 * functions at past times, so every state on screen is one the app itself could produce.
 */
export function generateSeed(today: string): SeedData {
  const anchor = anchorDay(today);
  const clock = clockFor(anchor);
  const rng = createRng(SEED);
  const usedNames = new Set<string>(NAMED.map((n) => n.name));
  const newName = (): string => {
    for (let i = 0; i < 500; i++) {
      const n = `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
      if (!usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
    throw new Error('Ran out of names');
  };

  const people: Person[] = [];
  let pid = 0;
  let tag = 4100;
  const hire = (name: string, roleId: string, site: SiteId, status: Person['status'] = 'active'): Person => {
    const p: Person = {
      id: `p-${String(++pid).padStart(3, '0')}`,
      name,
      email: emailFor(name),
      roleId,
      site,
      managerId: null,
      status,
      startDate: addDays(anchor, -rng.int(120, 3200)),
      grants: status === 'active' ? resolvedIds(roleId, site, ROLE_TEMPLATES, CATALOG) : [],
      deviceTag: `CLH-${++tag}`,
    };
    people.push(p);
    return p;
  };

  for (const n of NAMED) hire(n.name, n.roleId, n.site);
  for (const [site, roles] of Object.entries(CLINIC_STAFF) as [SiteId, Record<string, number>][]) {
    for (const [roleId, count] of Object.entries(roles)) {
      for (let i = 0; i < count; i++) hire(newName(), roleId, site);
    }
  }
  for (let i = 0; i < 18; i++) hire(newName(), 'biller', 'remote');
  for (let i = 0; i < 2; i++) hire(newName(), 'care-coordinator', 'remote');
  for (let i = 0; i < 4; i++) hire(newName(), 'finance-analyst', 'asheville');

  // Reporting lines: clinic staff to the clinic manager, remote billing to the revenue director.
  const byName = (n: string) => people.find((p) => p.name === n) as Person;
  const ceo = byName('Rebecca Thornbury');
  for (const p of people) {
    if (p === ceo) continue;
    if (['executive', 'it-technician', 'hr-generalist', 'finance-analyst'].includes(p.roleId)) {
      p.managerId =
        p.roleId === 'it-technician' && p.name !== 'Priya Raman' ? byName('Priya Raman').id : ceo.id;
      continue;
    }
    if (p.site === 'remote') {
      p.managerId = byName('Ines Calderon').id;
      continue;
    }
    if (p.roleId === 'manager') {
      p.managerId = byName('Naomi Westbrook').id;
      continue;
    }
    p.managerId = people.find((m) => m.roleId === 'manager' && m.site === p.site)?.id ?? ceo.id;
  }

  const pick = (roleId: string, site: SiteId, nth = 0): Person => {
    const list = people.filter((p) => p.roleId === roleId && p.site === site && p.status === 'active');
    const p = list[nth];
    if (!p) throw new Error(`No ${roleId} at ${site}`);
    return p;
  };

  // Hand-made exceptions: access granted outside a role template (what a mover diff should catch).
  pick('ma', 'greenville', 1).grants.push('group.vpn', 'app.efax');
  pick('nurse', 'roanoke', 0).grants.push('app.hris.manager');
  pick('front-desk', 'charlotte', 2).grants.push('app.clearinghouse');

  const cases: Case[] = [];
  const drafts: AuditDraft[] = [];
  const counters: Record<CaseType, number> = { joiner: 412, mover: 186, leaver: 297 };
  const prefix: Record<CaseType, string> = { joiner: 'JN', mover: 'MV', leaver: 'LV' };
  const [it1, it2] = IT_TEAM;
  const hr = `${HR_LEAD}`;

  const ok = (r: Result): Case => {
    if (!r.ok) throw new Error(`Seed step failed: ${r.error}`);
    drafts.push(...r.events);
    return r.case;
  };

  const open = (
    type: CaseType,
    person: Person,
    openedAt: string,
    effectiveDate: string,
    extra: {
      toRoleId?: string;
      toSite?: SiteId;
      termination?: 'voluntary' | 'involuntary';
      note?: string;
    } = {},
  ) => {
    const id = `${prefix[type]}-${String(++counters[type]).padStart(4, '0')}`;
    const r = openCase({ id, type, person, openedAt, effectiveDate, actor: hr, ...extra }, CTX);
    drafts.push(...r.events);
    return r.case;
  };

  const done = (c: Case, step: string, when: string, actor: string) =>
    ok(completeStep(c, step, actor, when, CTX));
  const approveAll = (c: Case, when: string, actor: string, except: string[] = []) => {
    let cur = c;
    for (const a of c.actions.filter(
      (x) => x.status === 'awaiting-approval' && !except.includes(x.entitlementId),
    )) {
      cur = ok(decideApproval(cur, a.id, true, actor, when, CTX));
    }
    return cur;
  };
  const stage = (c: Case, id: MigrationStageId, when: string, actor: string) =>
    ok(advanceMigration(c, id, actor, when));
  const bd = (n: number) => addBusinessDays(anchor, n);

  const mgrName = (p: Person) => people.find((m) => m.id === p.managerId)?.name ?? hr;

  const finishPerson = (c: Case, person: Person) => {
    const idx = people.indexOf(person);
    people[idx] = personAfter(person, c);
    cases.push(c);
  };

  const newStarter = (roleId: string, site: SiteId, startDate: string) => {
    const p = hire(newName(), roleId, site, 'pre-start');
    p.startDate = startDate;
    p.managerId =
      site === 'remote'
        ? byName('Ines Calderon').id
        : (people.find((m) => m.roleId === 'manager' && m.site === site)?.id ?? ceo.id);
    return p;
  };

  // Closed history first (older events come first in the audit chain after sorting).
  {
    // Leavers closed in the last three months: their seats are part of the reclaim numbers.
    const history: [string, SiteId, number][] = [
      ['nurse', 'durham', -52],
      ['biller', 'remote', -38],
      ['front-desk', 'knoxville', -24],
      ['care-coordinator', 'asheville', -15],
      ['ma', 'boone', -9],
    ];
    for (const [roleId, site, offset] of history) {
      const p = hire(newName(), roleId, site);
      p.managerId =
        people.find((m) => m.roleId === 'manager' && m.site === site)?.id ?? byName('Ines Calderon').id;
      const last = bd(offset);
      let c = open('leaver', p, at(addBusinessDays(last, -10), '09:20'), last);
      c = done(c, 'hr-notice', at(addBusinessDays(last, -10), '11:00'), hr);
      c = done(c, 'device-collect', at(last, '15:30'), mgrName(p));
      c = done(c, 'access-cut', at(last, '16:50'), it1);
      c = done(c, 'revoke-apps', at(addBusinessDays(last, 1), '10:15'), it1);
      c = done(c, 'mailbox', at(addBusinessDays(last, 1), '10:40'), it2);
      c = done(c, 'data-handover', at(addBusinessDays(last, 2), '14:00'), mgrName(p));
      c = done(c, 'licence-reclaim', at(addBusinessDays(last, 2), '15:10'), it2);
      c = done(c, 'device-wipe', at(addBusinessDays(last, 3), '11:30'), it2);
      c = done(c, 'final-check', at(addBusinessDays(last, 4), '16:00'), hr);
      finishPerson(c, p);
    }

    // A mover closed a month ago: front desk to medical assistant, device migrated.
    const p = pick('front-desk', 'knoxville', 0);
    const eff = bd(-22);
    let c = open('mover', p, at(addBusinessDays(eff, -6), '10:00'), eff, { toRoleId: 'ma' });
    c = done(c, 'hr-confirm', at(addBusinessDays(eff, -6), '13:00'), hr);
    c = done(c, 'diff-review', at(addBusinessDays(eff, -5), '10:30'), it1);
    c = approveAll(c, at(addBusinessDays(eff, -3), '09:45'), 'Naomi Westbrook');
    c = done(c, 'approvals', at(addBusinessDays(eff, -3), '09:50'), 'Naomi Westbrook');
    c = done(c, 'training', at(addBusinessDays(eff, -2), '12:00'), hr);
    c = done(c, 'grant', at(eff, '08:40'), it1);
    for (const [i, s] of (['backup', 'compat', 'agent', 'profile', 'apps', 'signoff'] as const).entries()) {
      c = stage(c, s, at(eff, `${String(9 + i).padStart(2, '0')}:10`), it2);
    }
    c = done(c, 'device-migration', at(eff, '15:20'), it2);
    c = done(c, 'remove', at(addBusinessDays(eff, 1), '10:00'), it1);
    c = done(c, 'manager-attest', at(addBusinessDays(eff, 4), '16:30'), mgrName(p));
    finishPerson(c, p);
  }

  // ---- Joiners ----
  {
    // Nurse starting next week in Charlotte; one approval still pending.
    const start = bd(5);
    const p = newStarter('nurse', 'charlotte', start);
    let c = open('joiner', p, at(bd(-4), '09:15'), start);
    c = done(c, 'hr-confirm', at(bd(-4), '12:20'), hr);
    c = done(c, 'identity', at(bd(-3), '10:05'), it1);
    const nursing = c.actions.find((a) => a.entitlementId === 'app.chartwell.nursing');
    if (nursing) c = ok(decideApproval(c, nursing.id, true, 'Naomi Westbrook', at(bd(-2), '15:40'), CTX));
    c = done(c, 'licences', at(bd(-2), '16:10'), it1);
    c = ok(toggleChecklist(c, 'device-prep', 0, it2, at(bd(-1), '11:00')));
    c = ok(toggleChecklist(c, 'device-prep', 1, it2, at(bd(-1), '11:20')));
    finishPerson(c, p);
  }
  {
    // Remote biller starting in two days; laptop on backorder and device prep is blocked.
    const start = bd(2);
    const p = newStarter('biller', 'remote', start);
    let c = open('joiner', p, at(bd(-7), '14:00'), start);
    c = done(c, 'hr-confirm', at(bd(-7), '16:30'), hr);
    c = done(c, 'identity', at(bd(-6), '09:40'), it2);
    c = approveAll(c, at(bd(-5), '11:00'), 'Ines Calderon');
    c = done(c, 'approvals', at(bd(-5), '11:05'), 'Ines Calderon');
    c = done(c, 'licences', at(bd(-5), '14:00'), it2);
    c = done(c, 'app-access', at(bd(-4), '10:30'), it2);
    c = done(c, 'welcome-kit', at(bd(-3), '09:00'), 'Ines Calderon');
    c = ok(startStep(c, 'device-prep', it2, at(bd(-3), '13:00')));
    c = ok(
      raiseBlocker(
        c,
        'device-prep',
        'Laptop backordered at the supplier, ETA Friday',
        it2,
        at(bd(-2), '10:10'),
      ),
    );
    finishPerson(c, p);
  }
  {
    // Front desk starter in Boone, opened this morning.
    const start = bd(8);
    const p = newStarter('front-desk', 'boone', start);
    const c = open('joiner', p, at(anchor, '08:40'), start);
    finishPerson(c, p);
  }
  {
    // Care coordinator who started yesterday in Durham; training and manager sign-off left.
    const start = bd(-1);
    const p = newStarter('care-coordinator', 'durham', start);
    let c = open('joiner', p, at(bd(-9), '10:00'), start);
    const mgr = 'Naomi Westbrook';
    c = done(c, 'hr-confirm', at(bd(-9), '15:00'), hr);
    c = done(c, 'identity', at(bd(-8), '09:30'), it1);
    c = approveAll(c, at(bd(-7), '10:00'), mgr);
    c = done(c, 'approvals', at(bd(-7), '10:05'), mgr);
    c = done(c, 'licences', at(bd(-6), '11:00'), it1);
    c = done(c, 'app-access', at(bd(-5), '15:00'), it1);
    c = done(c, 'device-prep', at(bd(-4), '16:00'), it2);
    c = done(c, 'welcome-kit', at(bd(-3), '12:00'), mgr);
    c = done(c, 'day-one', at(start, '09:40'), it1);
    c = ok(startStep(c, 'training', hr, at(start, '13:00')));
    finishPerson(c, p);
  }
  {
    // Physician joining Asheville in two and a half weeks; restricted access waiting on the CMO.
    const start = bd(12);
    const p = newStarter('provider', 'asheville', start);
    let c = open('joiner', p, at(bd(-1), '14:00'), start);
    c = done(c, 'hr-confirm', at(bd(-1), '16:00'), hr);
    c = done(c, 'identity', at(anchor, '09:10'), it1);
    finishPerson(c, p);
  }

  // ---- Movers ----
  {
    // MA to nurse in Greenville, moved six business days ago. Old access still not removed.
    const p = pick('ma', 'greenville', 1);
    const eff = bd(-6);
    let c = open('mover', p, at(bd(-12), '11:00'), eff, { toRoleId: 'nurse' });
    c = done(c, 'hr-confirm', at(bd(-12), '15:00'), hr);
    c = done(c, 'diff-review', at(bd(-11), '10:00'), it1);
    c = approveAll(c, at(bd(-9), '14:30'), 'Naomi Westbrook');
    c = done(c, 'approvals', at(bd(-9), '14:35'), 'Naomi Westbrook');
    c = done(c, 'training', at(bd(-8), '10:00'), hr);
    c = done(c, 'grant', at(eff, '08:50'), it2);
    c = stage(c, 'backup', at(eff, '10:00'), it2);
    c = stage(c, 'compat', at(eff, '10:40'), it2);
    c = stage(c, 'agent', at(eff, '11:30'), it2);
    finishPerson(c, p);
  }
  {
    // Front desk in Charlotte moving to the remote billing team; approvals half done.
    const p = pick('front-desk', 'charlotte', 2);
    const eff = bd(3);
    let c = open('mover', p, at(bd(-2), '09:30'), eff, { toRoleId: 'biller', toSite: 'remote' });
    c = done(c, 'hr-confirm', at(bd(-2), '11:30'), hr);
    c = done(c, 'diff-review', at(bd(-1), '10:20'), it1);
    const biller = c.actions.find((a) => a.entitlementId === 'app.ledgerline.biller');
    if (biller) c = ok(decideApproval(c, biller.id, true, 'Ines Calderon', at(bd(-1), '15:00'), CTX));
    finishPerson(c, p);
  }
  {
    // Nurse promoted to clinic manager in Roanoke; laptop failed the compatibility check.
    const p = pick('nurse', 'roanoke', 0);
    const eff = bd(-2);
    let c = open('mover', p, at(bd(-8), '10:00'), eff, { toRoleId: 'manager' });
    c = done(c, 'hr-confirm', at(bd(-8), '13:00'), hr);
    c = done(c, 'diff-review', at(bd(-7), '09:30'), it1);
    c = approveAll(c, at(bd(-5), '16:00'), 'Naomi Westbrook');
    c = done(c, 'approvals', at(bd(-5), '16:05'), 'Naomi Westbrook');
    c = done(c, 'training', at(bd(-4), '10:00'), hr);
    c = done(c, 'grant', at(eff, '08:30'), it1);
    const nursing = c.actions.find((a) => a.entitlementId === 'app.chartwell.nursing');
    if (nursing) c = ok(completeAction(c, nursing.id, it1, at(eff, '09:00'), CTX));
    c = stage(c, 'backup', at(eff, '10:15'), it2);
    c = ok(
      failMigration(
        c,
        'compat',
        'Firmware too old for the Windows 11 image, update scheduled',
        it2,
        at(eff, '11:00'),
      ),
    );
    finishPerson(c, p);
  }
  {
    // Biller moving to finance in Asheville, opened this morning.
    const p = pick('biller', 'remote', 3);
    const c = open('mover', p, at(anchor, '09:05'), bd(9), {
      toRoleId: 'finance-analyst',
      toSite: 'asheville',
    });
    finishPerson(c, p);
  }

  // ---- Leavers ----
  {
    // Involuntary exit this morning in Chattanooga: access cut is already past its one-hour SLA.
    const p = pick('ma', 'chattanooga', 2);
    let c = open('leaver', p, at(anchor, '09:00'), anchor, {
      termination: 'involuntary',
      note: 'Involuntary termination. Cut access before the meeting ends.',
    });
    c = done(c, 'hr-notice', at(anchor, '09:12'), hr);
    finishPerson(c, p);
  }
  {
    // Nurse in Spartanburg who left yesterday; access cut 20 minutes late, apps being revoked.
    const p = pick('nurse', 'spartanburg', 1);
    const last = bd(-1);
    let c = open('leaver', p, at(bd(-10), '10:00'), last);
    c = done(c, 'hr-notice', at(bd(-10), '14:00'), hr);
    c = done(c, 'device-collect', at(last, '16:00'), mgrName(p));
    c = done(c, 'access-cut', at(last, '17:20'), it1);
    c = done(c, 'mailbox', at(anchor, '09:00'), it1);
    for (const a of c.actions.filter((x) => x.stepId === 'revoke-apps').slice(0, 4)) {
      c = ok(completeAction(c, a.id, it1, at(anchor, '09:30'), CTX));
    }
    c = ok(toggleChecklist(c, 'data-handover', 0, mgrName(p), at(anchor, '10:00')));
    finishPerson(c, p);
  }
  {
    // Remote biller who left four business days ago: billing and claims access still open.
    const p = pick('biller', 'remote', 6);
    const last = bd(-4);
    let c = open('leaver', p, at(bd(-14), '11:00'), last);
    c = done(c, 'hr-notice', at(bd(-14), '15:00'), hr);
    c = done(c, 'access-cut', at(last, '16:45'), it2);
    c = done(c, 'mailbox', at(addBusinessDays(last, 1), '10:00'), it2);
    const relay = c.actions.find((a) => a.entitlementId === 'app.relay');
    if (relay) c = ok(completeAction(c, relay.id, it2, at(addBusinessDays(last, 1), '10:20'), CTX));
    c = ok(
      raiseBlocker(
        c,
        'device-collect',
        'Return box sent, waiting for courier pickup',
        'Ines Calderon',
        at(last, '12:00'),
      ),
    );
    finishPerson(c, p);
  }
  {
    // Front desk in Charlotte leaving next week.
    const p = pick('front-desk', 'charlotte', 0);
    let c = open('leaver', p, at(bd(-1), '13:00'), bd(4));
    c = done(c, 'hr-notice', at(bd(-1), '15:30'), hr);
    finishPerson(c, p);
  }
  {
    // Care coordinator in Durham leaving tomorrow.
    const p = pick('care-coordinator', 'durham', 1);
    let c = open('leaver', p, at(bd(-6), '09:45'), bd(1));
    c = done(c, 'hr-notice', at(bd(-6), '12:00'), hr);
    finishPerson(c, p);
  }

  // Order the log by time (stable), then seal it into one hash chain.
  const ordered = drafts
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.at === b.d.at ? a.i - b.i : a.d.at < b.d.at ? -1 : 1));
  const audit = seal(
    [],
    ordered.map((x) => x.d),
  );
  cases.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
  return { people, cases, audit, clock, anchor };
}
