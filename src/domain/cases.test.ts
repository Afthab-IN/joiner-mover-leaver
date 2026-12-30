import { describe, expect, it } from 'vitest';
import {
  advanceMigration,
  clearBlocker,
  completeAction,
  completeStep,
  decideApproval,
  failMigration,
  grantsAfter,
  openCase,
  personAfter,
  raiseBlocker,
  startStep,
  toggleChecklist,
  viewCase,
  type Result,
} from './cases';
import { ctx, person, T } from './fixtures';
import type { Case } from './types';

const ok = (r: Result): Case => {
  if (!r.ok) throw new Error(r.error);
  return r.case;
};
const err = (r: Result) => (r.ok ? '' : r.error);

// Monday 2027-01-04 start; case opened Monday 2026-12-21.
const OPEN = T('2026-12-21', '09:00');

function joiner() {
  const p = person('nurse', 'charlotte', { status: 'pre-start', grants: [] });
  return openCase(
    { id: 'JN-1', type: 'joiner', person: p, openedAt: OPEN, effectiveDate: '2027-01-04', actor: 'HR' },
    ctx,
  );
}

describe('openCase', () => {
  it('plans a joiner from the resolved role template', () => {
    const { case: c, events } = joiner();
    expect(c.actions.every((a) => a.op === 'grant')).toBe(true);
    expect(c.actions.map((a) => a.entitlementId)).toContain('app.chartwell.nursing');
    expect(c.actions.find((a) => a.entitlementId === 'app.m365.e3')?.stepId).toBe('licences');
    expect(c.actions.find((a) => a.entitlementId === 'hw.tablet')?.stepId).toBe('device-prep');
    expect(c.actions.find((a) => a.entitlementId === 'trn.hipaa')?.stepId).toBe('training');
    expect(c.baselineGrants).toEqual([]);
    expect(events[0]?.action).toBe('joiner.opened');
  });

  it('holds elevated and restricted items for approval', () => {
    const { case: c } = joiner();
    expect(c.actions.find((a) => a.entitlementId === 'app.chartwell.nursing')?.status).toBe(
      'awaiting-approval',
    );
    expect(c.actions.find((a) => a.entitlementId === 'group.all-staff')?.status).toBe('pending');
  });

  it('plans a mover from the diff, with a device migration when the primary device changes', () => {
    const p = person('ma', 'greenville');
    const { case: c } = openCase(
      {
        id: 'MV-1',
        type: 'mover',
        person: p,
        openedAt: OPEN,
        effectiveDate: '2027-01-04',
        toRoleId: 'nurse',
        actor: 'HR',
      },
      ctx,
    );
    expect(c.fromRoleId).toBe('ma');
    expect(c.toRoleId).toBe('nurse');
    expect(
      c.actions
        .filter((a) => a.op === 'revoke')
        .map((a) => a.entitlementId)
        .sort(),
    ).toEqual(['app.chartwell.ma', 'app.m365.f3', 'hw.shared-workstation'].sort());
    expect(c.migration?.toDevice).toBe('hw.clinical-laptop');
    expect(c.migration?.stages.map((s) => s.id)).toEqual([
      'backup',
      'compat',
      'agent',
      'profile',
      'apps',
      'signoff',
    ]);
  });

  it('skips the migration step and routes accessories to grant and remove when the device stays', () => {
    const p = person('nurse', 'durham');
    const { case: c } = openCase(
      {
        id: 'MV-2',
        type: 'mover',
        person: p,
        openedAt: OPEN,
        effectiveDate: '2027-01-04',
        toRoleId: 'provider',
        actor: 'HR',
      },
      ctx,
    );
    expect(c.migration).toBeUndefined();
    expect(c.steps.find((s) => s.id === 'device-migration')?.status).toBe('skipped');
    expect(c.actions.find((a) => a.entitlementId === 'hw.phone')?.stepId).toBe('grant');
    expect(c.actions.find((a) => a.entitlementId === 'hw.tablet')?.stepId).toBe('remove');
  });

  it('plans a leaver to revoke everything except completed training', () => {
    const p = person('biller', 'remote');
    const { case: c } = openCase(
      { id: 'LV-1', type: 'leaver', person: p, openedAt: OPEN, effectiveDate: '2027-01-04', actor: 'HR' },
      ctx,
    );
    const revoked = c.actions.map((a) => a.entitlementId);
    expect(revoked).toContain('app.clearinghouse');
    expect(revoked.some((x) => x.startsWith('trn.'))).toBe(false);
    expect(c.actions.every((a) => a.status === 'pending' && a.op === 'revoke')).toBe(true);
    expect(c.actions.find((a) => a.entitlementId === 'app.m365.e3')?.stepId).toBe('licence-reclaim');
    expect(c.actions.find((a) => a.entitlementId === 'hw.laptop')?.stepId).toBe('device-collect');
    expect(c.termination).toBe('voluntary');
  });

  it('refuses a mover without a target role', () => {
    expect(() =>
      openCase(
        {
          id: 'x',
          type: 'mover',
          person: person('ma'),
          openedAt: OPEN,
          effectiveDate: '2027-01-04',
          actor: 'HR',
        },
        ctx,
      ),
    ).toThrow('needs a new role');
  });
});

describe('step guards', () => {
  it('locks a step until its dependencies are done', () => {
    const { case: c } = joiner();
    const r = completeStep(c, 'identity', 'IT', T('2026-12-21', '10:00'), ctx);
    expect(err(r)).toBe('"Account and mailbox" is waiting for: HR confirms hire.');
    const v = viewCase(c, T('2026-12-21', '10:00'));
    expect(v.steps.find((s) => s.def.id === 'identity')?.status).toBe('locked');
    expect(v.steps.find((s) => s.def.id === 'hr-confirm')?.status).toBe('ready');
  });

  it('refuses to finish a step whose items wait for approval', () => {
    let c = joiner().case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '11:00'), ctx));
    c = ok(completeStep(c, 'identity', 'IT', T('2026-12-22', '10:00'), ctx));
    expect(err(completeStep(c, 'approvals', 'Mgr', T('2026-12-22', '11:00'), ctx))).toMatch(
      /still need an approval decision/,
    );
    expect(err(completeStep(c, 'app-access', 'IT', T('2026-12-22', '11:00'), ctx))).toMatch(
      /waiting for: Data owner approvals/,
    );
  });

  it('turns approvals into pending work or denials, then provisions only approved items', () => {
    let c = joiner().case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '11:00'), ctx));
    c = ok(completeStep(c, 'identity', 'IT', T('2026-12-22', '10:00'), ctx));
    const awaiting = c.actions.filter((a) => a.status === 'awaiting-approval');
    expect(awaiting.length).toBeGreaterThan(1);
    const [first, ...rest] = awaiting;
    c = ok(decideApproval(c, first!.id, false, 'Clinical Director', T('2026-12-22', '12:00'), ctx));
    for (const a of rest)
      c = ok(decideApproval(c, a.id, true, 'Clinical Director', T('2026-12-22', '12:05'), ctx));
    expect(err(decideApproval(c, first!.id, true, 'x', T('2026-12-22', '12:06'), ctx))).toMatch(
      /not waiting/,
    );
    c = ok(completeStep(c, 'approvals', 'Mgr', T('2026-12-22', '12:10'), ctx));
    c = ok(completeStep(c, 'app-access', 'IT', T('2026-12-23', '09:00'), ctx));
    const denied = c.actions.find((a) => a.id === first!.id);
    expect(denied?.status).toBe('denied');
    expect(grantsAfter(c)).not.toContain(denied?.entitlementId);
    expect(c.actions.filter((a) => a.stepId === 'app-access' && a.status === 'pending')).toEqual([]);
  });

  it('blocks completion while a blocker is raised, and records who cleared it', () => {
    let c = joiner().case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '11:00'), ctx));
    c = ok(completeStep(c, 'identity', 'IT', T('2026-12-22', '10:00'), ctx));
    expect(err(raiseBlocker(c, 'device-prep', ' ', 'IT', T('2026-12-22', '11:00')))).toMatch(/Describe/);
    c = ok(raiseBlocker(c, 'device-prep', 'Laptop backordered', 'IT', T('2026-12-22', '11:00')));
    expect(viewCase(c, T('2026-12-22', '11:00')).steps.find((s) => s.def.id === 'device-prep')?.status).toBe(
      'blocked',
    );
    expect(err(completeStep(c, 'device-prep', 'IT', T('2026-12-22', '12:00'), ctx))).toBe(
      'Blocked: Laptop backordered',
    );
    const cleared = clearBlocker(c, 'device-prep', 'Priya', T('2026-12-23', '09:00'));
    expect(cleared.ok && cleared.events[0]?.detail).toContain('Laptop backordered');
    c = ok(cleared);
    expect(err(clearBlocker(c, 'device-prep', 'Priya', T('2026-12-23', '09:01')))).toMatch(/No blocker/);
    c = ok(completeStep(c, 'device-prep', 'IT', T('2026-12-23', '10:00'), ctx));
    expect(c.steps.find((s) => s.id === 'device-prep')?.checked).toEqual([true, true, true]);
  });

  it('logs each item completed by a step, and marks late completion', () => {
    let c = joiner().case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '11:00'), ctx));
    // Identity is due three business days before the Monday start: Wednesday 30th, 08:00.
    const r = completeStep(c, 'identity', 'IT', T('2026-12-30', '09:00'), ctx);
    expect(r.ok && r.events.at(-1)?.detail).toBe('Account and mailbox (after SLA)');
    c = ok(r);
    const lic = completeStep(c, 'licences', 'IT', T('2026-12-30', '10:00'), ctx);
    expect(lic.ok && lic.events.filter((e) => e.action === 'access.granted').length).toBe(1);
  });

  it('never completes a finished step twice', () => {
    let c = joiner().case;
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '11:00'), ctx));
    expect(err(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '12:00'), ctx))).toMatch(
      /already finished/,
    );
    expect(err(startStep(c, 'hr-confirm', 'HR', T('2026-12-21', '12:00')))).toMatch(/already finished/);
  });

  it('starts a step on the first checklist tick and can untick', () => {
    let c = joiner().case;
    c = ok(toggleChecklist(c, 'hr-confirm', 1, 'HR', T('2026-12-21', '09:30')));
    expect(c.steps[0]?.status).toBe('in-progress');
    expect(c.steps[0]?.checked).toEqual([false, true, false]);
    const r = toggleChecklist(c, 'hr-confirm', 1, 'HR', T('2026-12-21', '09:31'));
    expect(r.ok && r.events[0]?.action).toBe('checklist.unticked');
    expect(err(toggleChecklist(c, 'hr-confirm', 9, 'HR', T('2026-12-21', '09:31')))).toMatch(/No such/);
  });

  it('closes the case when the last step finishes', () => {
    const p = person('front-desk', 'boone');
    let c = openCase(
      { id: 'LV-9', type: 'leaver', person: p, openedAt: OPEN, effectiveDate: '2026-12-23', actor: 'HR' },
      ctx,
    ).case;
    const order = [
      'hr-notice',
      'access-cut',
      'revoke-apps',
      'mailbox',
      'data-handover',
      'device-collect',
      'licence-reclaim',
      'device-wipe',
    ];
    for (const s of order) c = ok(completeStep(c, s, 'IT', T('2026-12-23', '16:00'), ctx));
    expect(c.closedAt).toBeUndefined();
    const last = completeStep(c, 'final-check', 'HR', T('2026-12-24', '10:00'), ctx);
    expect(last.ok && last.events.at(-1)?.action).toBe('leaver.closed');
    c = ok(last);
    expect(c.closedAt).toBe(T('2026-12-24', '10:00'));
    expect(grantsAfter(c)).toEqual(p.grants.filter((g) => g.startsWith('trn.')));
    expect(err(startStep(c, 'final-check', 'HR', T('2026-12-24', '11:00')))).toBe('This case is closed.');
  });
});

describe('device migration sub-flow', () => {
  const open = () =>
    openCase(
      {
        id: 'MV-3',
        type: 'mover',
        person: person('ma', 'greenville'),
        openedAt: OPEN,
        effectiveDate: '2027-01-04',
        toRoleId: 'nurse',
        actor: 'HR',
      },
      ctx,
    ).case;
  const ready = () => {
    let c = open();
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '10:00'), ctx));
    return ok(completeStep(c, 'diff-review', 'IT', T('2026-12-21', '11:00'), ctx));
  };

  it('waits for the access diff review', () => {
    expect(err(advanceMigration(open(), 'backup', 'IT', T('2026-12-21', '10:00')))).toMatch(/waiting for/);
  });

  it('runs stages strictly in order', () => {
    let c = ready();
    expect(err(advanceMigration(c, 'agent', 'IT', T('2026-12-22', '09:00')))).toBe(
      'Finish "Backup confirmed" first.',
    );
    c = ok(advanceMigration(c, 'backup', 'IT', T('2026-12-22', '09:00')));
    expect(err(advanceMigration(c, 'backup', 'IT', T('2026-12-22', '09:05')))).toMatch(/already done/);
    c = ok(advanceMigration(c, 'compat', 'IT', T('2026-12-22', '09:10')));
    expect(c.migration?.stages.filter((s) => s.status === 'done').map((s) => s.id)).toEqual([
      'backup',
      'compat',
    ]);
  });

  it('blocks the step on a failed stage and unblocks when the retry passes', () => {
    let c = ok(advanceMigration(ready(), 'backup', 'IT', T('2026-12-22', '09:00')));
    expect(err(failMigration(c, 'compat', '', 'IT', T('2026-12-22', '09:30')))).toMatch(/Say what failed/);
    c = ok(failMigration(c, 'compat', 'Firmware too old', 'IT', T('2026-12-22', '09:30')));
    const step = c.steps.find((s) => s.id === 'device-migration');
    expect(step?.blocker?.reason).toBe('Compatibility checks failed: Firmware too old');
    expect(err(advanceMigration(c, 'agent', 'IT', T('2026-12-22', '10:00')))).toMatch(
      /Finish "Compatibility checks"/,
    );
    const retry = advanceMigration(c, 'compat', 'IT', T('2026-12-23', '10:00'));
    expect(retry.ok && retry.events.map((e) => e.action)).toEqual(['migration.stage', 'blocker.cleared']);
    c = ok(retry);
    expect(c.steps.find((s) => s.id === 'device-migration')?.blocker).toBeUndefined();
  });

  it('cannot finish the migration step with stages left', () => {
    let c = ready();
    expect(err(completeStep(c, 'device-migration', 'IT', T('2026-12-22', '09:00'), ctx))).toBe(
      'Device migration has 6 stages left.',
    );
    for (const s of ['backup', 'compat', 'agent', 'profile', 'apps', 'signoff'] as const) {
      c = ok(advanceMigration(c, s, 'IT', T('2026-12-22', '10:00')));
    }
    c = ok(completeStep(c, 'device-migration', 'IT', T('2026-12-22', '16:00'), ctx));
    expect(grantsAfter(c)).toContain('hw.clinical-laptop');
    expect(grantsAfter(c)).not.toContain('hw.shared-workstation');
  });
});

describe('completeAction and personAfter', () => {
  it('completes single items once the step is unlocked and not blocked', () => {
    const p = person('biller', 'remote');
    let c = openCase(
      { id: 'LV-2', type: 'leaver', person: p, openedAt: OPEN, effectiveDate: '2026-12-23', actor: 'HR' },
      ctx,
    ).case;
    const clearing = c.actions.find((a) => a.entitlementId === 'app.clearinghouse')!;
    expect(err(completeAction(c, clearing.id, 'IT', T('2026-12-21', '10:00'), ctx))).toMatch(/waiting for/);
    c = ok(completeStep(c, 'hr-notice', 'HR', T('2026-12-21', '10:00'), ctx));
    c = ok(completeStep(c, 'access-cut', 'IT', T('2026-12-23', '16:00'), ctx));
    c = ok(completeAction(c, clearing.id, 'IT', T('2026-12-23', '16:10'), ctx));
    expect(err(completeAction(c, clearing.id, 'IT', T('2026-12-23', '16:11'), ctx))).toBe('Already done.');
    expect(grantsAfter(c)).not.toContain('app.clearinghouse');
    const after = personAfter(p, c);
    expect(after.status).toBe('departed');
    expect(after.endDate).toBe('2026-12-23');
  });

  it('moves a mover to the new role once new access is granted', () => {
    const p = person('nurse', 'durham');
    let c = openCase(
      {
        id: 'MV-4',
        type: 'mover',
        person: p,
        openedAt: OPEN,
        effectiveDate: '2027-01-04',
        toRoleId: 'provider',
        actor: 'HR',
      },
      ctx,
    ).case;
    expect(personAfter(p, c).roleId).toBe('nurse');
    c = ok(completeStep(c, 'hr-confirm', 'HR', T('2026-12-21', '10:00'), ctx));
    c = ok(completeStep(c, 'diff-review', 'IT', T('2026-12-21', '11:00'), ctx));
    for (const a of c.actions.filter((x) => x.status === 'awaiting-approval'))
      c = ok(decideApproval(c, a.id, true, 'CMO', T('2026-12-22', '09:00'), ctx));
    c = ok(completeStep(c, 'approvals', 'CMO', T('2026-12-22', '09:10'), ctx));
    c = ok(completeStep(c, 'grant', 'IT', T('2027-01-04', '08:30'), ctx));
    const after = personAfter(p, c);
    expect(after.roleId).toBe('provider');
    expect(after.grants).toContain('app.chartwell.provider');
    // Old access stays until the remove step: that is the privilege creep window.
    expect(after.grants).toContain('app.chartwell.nursing');
  });

  it('activates a joiner on the day-one checklist', () => {
    const p = person('ma', 'boone', { status: 'pre-start', grants: [] });
    const c = openCase(
      { id: 'JN-2', type: 'joiner', person: p, openedAt: OPEN, effectiveDate: '2027-01-04', actor: 'HR' },
      ctx,
    ).case;
    expect(personAfter(p, c).status).toBe('pre-start');
    const done: Case = {
      ...c,
      steps: c.steps.map((s) => (s.id === 'day-one' ? { ...s, status: 'done' } : s)),
    };
    expect(personAfter(p, done).status).toBe('active');
  });
});

describe('viewCase SLA roll-up', () => {
  it('flags an involuntary leaver whose access is still on after one hour', () => {
    const p = person('ma', 'chattanooga');
    let c = openCase(
      {
        id: 'LV-3',
        type: 'leaver',
        person: p,
        openedAt: T('2026-12-30', '09:00'),
        effectiveDate: '2026-12-30',
        termination: 'involuntary',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-notice', 'HR', T('2026-12-30', '09:12'), ctx));
    expect(viewCase(c, T('2026-12-30', '09:40')).dueSoon.map((s) => s.def.id)).toContain('access-cut');
    const v = viewCase(c, T('2026-12-30', '10:30'));
    expect(v.breached.map((s) => s.def.id)).toEqual(['access-cut']);
    expect(v.done).toBe(1);
    expect(v.active.map((s) => s.def.id)).toEqual(['access-cut', 'device-collect']);
  });

  it('gives a voluntary leaver until 17:00 on the last day', () => {
    const p = person('ma', 'chattanooga');
    let c = openCase(
      {
        id: 'LV-4',
        type: 'leaver',
        person: p,
        openedAt: T('2026-12-21', '09:00'),
        effectiveDate: '2026-12-30',
        actor: 'HR',
      },
      ctx,
    ).case;
    c = ok(completeStep(c, 'hr-notice', 'HR', T('2026-12-21', '10:00'), ctx));
    const cut = (now: string) => viewCase(c, now).steps.find((s) => s.def.id === 'access-cut')?.sla.state;
    expect(cut(T('2026-12-30', '10:30'))).toBe('on-track');
    expect(cut(T('2026-12-30', '13:30'))).toBe('due-soon');
    expect(cut(T('2026-12-30', '17:01'))).toBe('breached');
  });
});
