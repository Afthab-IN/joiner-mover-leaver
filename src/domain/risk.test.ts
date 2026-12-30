import { describe, expect, it } from 'vitest';
import { completeAction, completeStep, decideApproval, openCase, raiseBlocker, type Result } from './cases';
import { CATALOG } from './catalog';
import { ctx, person, T } from './fixtures';
import { leaverExposure, lineHealth, privilegeCreep } from './risk';
import type { Case } from './types';

const ok = (r: Result): Case => {
  if (!r.ok) throw new Error(r.error);
  return r.case;
};

const leaver = (termination: 'voluntary' | 'involuntary', role = 'biller', last = '2026-12-30') => {
  let c = openCase(
    {
      id: `LV-${termination}`,
      type: 'leaver',
      person: person(role, 'remote'),
      openedAt: T(last, '09:00'),
      effectiveDate: last,
      termination,
      actor: 'HR',
    },
    ctx,
  ).case;
  c = ok(completeStep(c, 'hr-notice', 'HR', T(last, '09:10'), ctx));
  return c;
};

describe('leaverExposure', () => {
  it('is empty while the access cut is still within SLA', () => {
    expect(leaverExposure([leaver('voluntary')], T('2026-12-30', '16:00'), CATALOG)).toEqual([]);
  });

  it('rates sign-in still enabled after the deadline as critical', () => {
    const [e] = leaverExposure([leaver('involuntary')], T('2026-12-30', '10:30'), CATALOG);
    expect(e?.severity).toBe('critical');
    expect(e?.hoursOverdue).toBeCloseTo(0.5, 5);
    expect(e?.restricted).toBeGreaterThan(0);
    // Restricted access is listed first so it is revoked first.
    expect(CATALOG.get(e!.open[0]!.entitlementId)?.sensitivity).toBe('restricted');
    expect(e?.open.some((a) => a.entitlementId.startsWith('hw.'))).toBe(false);
  });

  it('rates apps left open after sign-in was cut as high when restricted, medium otherwise', () => {
    let c = leaver('voluntary', 'biller', '2026-12-28');
    c = ok(completeStep(c, 'access-cut', 'IT', T('2026-12-28', '16:30'), ctx));
    const now = T('2026-12-30', '10:00');
    expect(leaverExposure([c], now, CATALOG)[0]?.severity).toBe('high');
    for (const a of c.actions.filter(
      (x) => x.stepId === 'revoke-apps' && CATALOG.get(x.entitlementId)?.sensitivity === 'restricted',
    )) {
      c = ok(completeAction(c, a.id, 'IT', T('2026-12-30', '09:00'), ctx));
    }
    const [e] = leaverExposure([c], now, CATALOG);
    expect(e?.severity).toBe('medium');
    expect(e?.restricted).toBe(0);
  });

  it('drops a leaver once app access is revoked', () => {
    let c = leaver('voluntary', 'front-desk', '2026-12-28');
    c = ok(completeStep(c, 'access-cut', 'IT', T('2026-12-28', '16:30'), ctx));
    c = ok(completeStep(c, 'revoke-apps', 'IT', T('2026-12-30', '09:00'), ctx));
    expect(leaverExposure([c], T('2026-12-30', '10:00'), CATALOG)).toEqual([]);
  });

  it('sorts critical before high and longer overdue first', () => {
    let older = leaver('voluntary', 'biller', '2026-12-22');
    older = ok(completeStep(older, 'access-cut', 'IT', T('2026-12-22', '16:30'), ctx));
    const list = leaverExposure([older, leaver('involuntary')], T('2026-12-30', '10:30'), CATALOG);
    expect(list.map((e) => e.severity)).toEqual(['critical', 'high']);
  });
});

describe('privilegeCreep', () => {
  const mover = () => {
    let c = openCase(
      {
        id: 'MV-c',
        type: 'mover',
        person: person('nurse', 'roanoke'),
        openedAt: T('2026-12-14', '09:00'),
        effectiveDate: '2026-12-21',
        toRoleId: 'manager',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-14', '10:00'), ctx));
    c = ok(completeStep(c, 'diff-review', 'IT', T('2026-12-14', '11:00'), ctx));
    return c;
  };

  it('lists old access within SLA as upcoming, not overdue', () => {
    const [e] = privilegeCreep([mover()], T('2026-12-22', '10:00'), CATALOG);
    expect(e?.overdue).toBe(false);
    expect(e?.open.length).toBeGreaterThan(0);
  });

  it('is overdue after five business days and high when restricted access is left', () => {
    const [e] = privilegeCreep([mover()], T('2026-12-29', '10:00'), CATALOG);
    expect(e?.overdue).toBe(true);
    expect(e?.severity).toBe('high');
    expect(e?.dueAt).toBe(T('2026-12-25', '17:00'));
  });

  it('disappears when the old access is removed', () => {
    let c = mover();
    c = ok(completeStep(c, 'remove', 'IT', T('2026-12-22', '10:00'), ctx));
    c = { ...c, actions: c.actions.map((a) => (a.op === 'revoke' ? { ...a, status: 'done' as const } : a)) };
    expect(privilegeCreep([c], T('2026-12-29', '10:00'), CATALOG)).toEqual([]);
  });
});

describe('lineHealth', () => {
  it('reports good service with nothing open', () => {
    expect(lineHealth([], 'joiner', T('2026-12-30', '10:00')).message).toBe('Good service, no open cases');
  });

  it('reports minor delays for a blocker and severe delays for a breach', () => {
    let c = openCase(
      {
        id: 'JN-h',
        type: 'joiner',
        person: person('nurse', 'boone', { grants: [] }),
        openedAt: T('2026-12-21', '09:00'),
        effectiveDate: '2027-01-11',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '10:00'), ctx));
    c = ok(raiseBlocker(c, 'identity', 'Directory sync down', 'IT', T('2026-12-21', '11:00')));
    const minor = lineHealth([c], 'joiner', T('2026-12-22', '10:00'));
    expect(minor.status).toBe('minor');
    expect(minor.message).toBe('Minor delays: 1 blocker');
    const severe = lineHealth([c], 'joiner', T('2027-01-07', '10:00'));
    expect(severe.status).toBe('severe');
    expect(severe.breached).toBeGreaterThan(0);
    void decideApproval;
  });
});
