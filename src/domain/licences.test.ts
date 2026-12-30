import { describe, expect, it } from 'vitest';
import { completeAction, completeStep, openCase, personAfter, type Result } from './cases';
import { CATALOG } from './catalog';
import { ctx, person, T } from './fixtures';
import { dailyCost, freedSeats, leaks, licencesHeld, nextMonthStart, reclaimReport } from './licences';
import type { Case, Licence, Person } from './types';

const ok = (r: Result): Case => {
  if (!r.ok) throw new Error(r.error);
  return r.case;
};

const lic = (
  id: string,
  seats: number,
  monthlyCost: number,
  billing: Licence['billing'] = 'monthly',
): Licence => ({
  id,
  name: id,
  vendor: 'Test',
  monthlyCost,
  seats,
  billing,
  renewal: '2027-07-01',
});

function leaverDone(p: Person, last: string): Case {
  let c = openCase(
    {
      id: `LV-${p.id}`,
      type: 'leaver',
      person: p,
      openedAt: T('2026-12-01', '09:00'),
      effectiveDate: last,
      actor: 'HR',
    },
    ctx,
  ).case;
  for (const s of ['hr-notice', 'access-cut', 'revoke-apps', 'mailbox', 'licence-reclaim']) {
    c = ok(completeStep(c, s, 'IT', T(last, '16:00'), ctx));
  }
  return c;
}

describe('licencesHeld', () => {
  it('counts one seat per licence however many entitlements use it', () => {
    expect([...licencesHeld(['app.chartwell.ma', 'app.chartwell.read'], CATALOG)]).toEqual(['lic.chartwell']);
    expect(licencesHeld(['group.all-staff', 'hw.badge'], CATALOG).size).toBe(0);
  });
});

describe('dailyCost', () => {
  it('spreads a monthly price over 365 days', () => {
    expect(dailyCost(lic('x', 1, 36.5))).toBeCloseTo(1.2, 6);
  });
});

describe('freedSeats', () => {
  it('frees every licensed seat a finished leaver held, dated by the last revoke', () => {
    const p = person('biller', 'remote');
    const c = leaverDone(p, '2026-12-18');
    const freed = freedSeats(c, CATALOG)
      .map((f) => f.licenceId)
      .sort();
    expect(freed).toEqual(
      ['lic.chartwell', 'lic.ledgerline', 'lic.lockbox', 'lic.m365-e3', 'lic.relay'].sort(),
    );
    expect(freedSeats(c, CATALOG).every((f) => f.at === T('2026-12-18', '16:00'))).toBe(true);
  });

  it('frees nothing until the revokes are done', () => {
    const p = person('biller', 'remote');
    const c = openCase(
      {
        id: 'LV-x',
        type: 'leaver',
        person: p,
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-18',
        actor: 'HR',
      },
      ctx,
    ).case;
    expect(freedSeats(c, CATALOG)).toEqual([]);
  });

  it('keeps the EHR seat on a level change (MA to nurse), even while the new level is pending', () => {
    const p = person('ma', 'greenville');
    let c = openCase(
      {
        id: 'MV-x',
        type: 'mover',
        person: p,
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-14',
        toRoleId: 'nurse',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-01', '10:00'), ctx));
    c = ok(completeStep(c, 'diff-review', 'IT', T('2026-12-01', '11:00'), ctx));
    for (const a of c.actions.filter((x) => x.op === 'revoke' && x.stepId === 'remove')) {
      c = ok(completeAction(c, a.id, 'IT', T('2026-12-15', '10:00'), ctx));
    }
    // EHR MA becomes EHR nursing: same seat. F3 becomes E3: a different licence, so F3 is freed.
    expect(freedSeats(c, CATALOG).map((f) => f.licenceId)).toEqual(['lic.m365-f3']);
  });

  it('frees a seat a mover no longer needs at all', () => {
    const p = person('front-desk', 'charlotte');
    let c = openCase(
      {
        id: 'MV-z',
        type: 'mover',
        person: p,
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-14',
        toRoleId: 'care-coordinator',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-01', '10:00'), ctx));
    c = ok(completeStep(c, 'diff-review', 'IT', T('2026-12-01', '11:00'), ctx));
    c = ok(completeStep(c, 'remove', 'IT', T('2026-12-15', '10:00'), ctx));
    expect(
      freedSeats(c, CATALOG)
        .map((f) => f.licenceId)
        .sort(),
    ).toEqual(['lic.ledgerline', 'lic.m365-f3']);
  });
});

describe('leaks', () => {
  const licences = [lic('lic.ledgerline', 10, 89), lic('lic.m365-e3', 10, 36.5)];

  it('charges whole days after 17:00 on the last day for seats still held', () => {
    const p = person('biller', 'remote');
    const c = openCase(
      {
        id: 'LV-l',
        type: 'leaver',
        person: p,
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-21',
        actor: 'HR',
      },
      ctx,
    ).case;
    const now = T('2026-12-24', '18:00');
    const found = leaks([c], licences, CATALOG, now);
    expect(found.map((l) => l.licenceId).sort()).toEqual(['lic.ledgerline', 'lic.m365-e3']);
    const e3 = found.find((l) => l.licenceId === 'lic.m365-e3');
    expect(e3?.days).toBe(3);
    expect(e3?.cost).toBe(3.6);
  });

  it('does not count anything before the end of the last day', () => {
    const p = person('biller', 'remote');
    const c = openCase(
      {
        id: 'LV-l',
        type: 'leaver',
        person: p,
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-21',
        actor: 'HR',
      },
      ctx,
    ).case;
    expect(leaks([c], licences, CATALOG, T('2026-12-21', '16:59'))).toEqual([]);
    expect(leaks([c], licences, CATALOG, T('2026-12-21', '17:30'))[0]?.cost).toBe(0);
  });

  it('stops leaking once the seats are revoked', () => {
    const c = leaverDone(person('biller', 'remote'), '2026-12-18');
    expect(leaks([c], licences, CATALOG, T('2026-12-30', '10:00'))).toEqual([]);
  });

  it('ignores joiners and movers', () => {
    const c = openCase(
      {
        id: 'MV-y',
        type: 'mover',
        person: person('biller', 'remote'),
        openedAt: T('2026-12-01', '09:00'),
        effectiveDate: '2026-12-02',
        toRoleId: 'finance-analyst',
        actor: 'HR',
      },
      ctx,
    ).case;
    expect(leaks([c], licences, CATALOG, T('2026-12-30', '10:00'))).toEqual([]);
  });
});

describe('reclaimReport', () => {
  const now = T('2026-12-30', '10:30');
  const ledger = lic('lic.ledgerline', 4, 89);
  const harbor = lic('lic.harbor', 3, 55, 'annual');

  it('works out pool, demand, purchases, surplus and savings per licence', () => {
    const leaverP = { ...person('biller', 'remote'), id: 'p-l' };
    const leaver = leaverDone(leaverP, '2026-12-18');
    const stay1 = { ...person('biller', 'remote'), id: 'p-1' };
    const stay2 = { ...person('front-desk', 'boone'), id: 'p-2' };
    const joinerP = { ...person('biller', 'remote', { status: 'pre-start', grants: [] }), id: 'p-j' };
    const joiner = openCase(
      {
        id: 'JN-z',
        type: 'joiner',
        person: joinerP,
        openedAt: T('2026-12-20', '09:00'),
        effectiveDate: '2027-01-04',
        actor: 'HR',
      },
      ctx,
    ).case;
    const people = [personAfter(leaverP, leaver), stay1, stay2, joinerP];
    const r = reclaimReport([ledger, harbor], people, [leaver, joiner], CATALOG, now);
    const row = r.rows.find((x) => x.licence.id === 'lic.ledgerline')!;
    expect(row.assigned).toBe(2); // the biller and the front desk lookup seat
    expect(row.available).toBe(2);
    expect(row.demand).toBe(1);
    expect(row.purchaseNeeded).toBe(0);
    expect(row.surplus).toBe(1);
    expect(row.reclaimed).toBe(1);
    expect(row.reclaimedMonthly).toBe(89);
    expect(row.avoidedAnnual).toBe(89 * 12);
    expect(row.cutAnnual).toBe(89 * 12);
    expect(row.cutFrom).toBe('2027-01-01');
    const h = r.rows.find((x) => x.licence.id === 'lic.harbor')!;
    expect(h.cutFrom).toBe('2027-07-01');
    expect(h.surplus).toBe(3);
    expect(r.totals.reclaimed).toBe(1);
    expect(r.totals.reclaimedAnnual).toBe(89 * 12);
  });

  it('asks for a purchase when demand is bigger than the free pool', () => {
    const people = [0, 1, 2, 3].map((i) => ({ ...person('biller', 'remote'), id: `p-${i}` }));
    const joiners = [0, 1].map((i) => {
      const jp = { ...person('biller', 'remote', { status: 'pre-start', grants: [] }), id: `p-j${i}` };
      people.push(jp);
      return openCase(
        {
          id: `JN-${i}`,
          type: 'joiner',
          person: jp,
          openedAt: T('2026-12-20', '09:00'),
          effectiveDate: '2027-01-04',
          actor: 'HR',
        },
        ctx,
      ).case;
    });
    const row = reclaimReport([ledger], people, joiners, CATALOG, now).rows[0]!;
    expect(row.available).toBe(0);
    expect(row.demand).toBe(2);
    expect(row.purchaseNeeded).toBe(2);
    expect(row.surplus).toBe(0);
    expect(row.avoidedAnnual).toBe(0);
  });

  it('only counts reclaims inside the window', () => {
    const c = leaverDone(person('biller', 'remote'), '2026-08-03');
    const r = reclaimReport([ledger], [], [c], CATALOG, now, 90);
    expect(r.totals.reclaimed).toBe(0);
    expect(reclaimReport([ledger], [], [c], CATALOG, now, 365).totals.reclaimed).toBe(1);
  });

  it('counts a seat still held by a departed person as neither free nor assigned', () => {
    const p = { ...person('biller', 'remote'), id: 'p-gone', status: 'departed' as const };
    const row = reclaimReport([ledger], [p], [], CATALOG, now).rows[0]!;
    expect(row.assigned).toBe(0);
    expect(row.available).toBe(3);
  });
});

describe('nextMonthStart', () => {
  it('rolls into the next year in December', () => {
    expect(nextMonthStart(T('2026-12-30', '10:00'))).toBe('2027-01-01');
    expect(nextMonthStart(T('2027-01-31', '23:00'))).toBe('2027-02-01');
  });
});
