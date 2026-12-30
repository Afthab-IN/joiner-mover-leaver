import { entitlement, entitlementLabel, type Catalog } from './catalog';
import { isUnlocked } from './dag';
import { deviceChange, diffAccess, type AccessDiff } from './diff';
import { dueAt, slaStatus, type SlaStatus } from './sla';
import { resolvedIds } from './templates';
import {
  MIGRATION_STAGES,
  type AuditDraft,
  type Case,
  type CaseAction,
  type CaseType,
  type MigrationStageId,
  type Person,
  type RoleTemplate,
  type SiteId,
  type StepDef,
  type StepState,
} from './types';
import { actionStep, WORKFLOWS } from './workflows';

export interface Ctx {
  catalog: Catalog;
  templates: readonly RoleTemplate[];
}

export interface OpenCaseInput {
  id: string;
  type: CaseType;
  person: Person;
  openedAt: string;
  effectiveDate: string;
  toRoleId?: string;
  toSite?: SiteId;
  termination?: 'voluntary' | 'involuntary';
  actor: string;
  note?: string;
}

const blankStep = (def: StepDef): StepState => ({
  id: def.id,
  status: 'todo',
  checked: (def.checklist ?? []).map(() => false),
});

/** The access diff a mover case is built from. */
export function moverDiff(person: Person, toRoleId: string, toSite: SiteId, ctx: Ctx): AccessDiff {
  const target = resolvedIds(toRoleId, toSite, ctx.templates, ctx.catalog);
  const oldRole = resolvedIds(person.roleId, person.site, ctx.templates, ctx.catalog);
  return diffAccess(person.grants, target, oldRole, ctx.catalog);
}

/** Opens a joiner, mover or leaver case with its actions planned from the role templates. */
export function openCase(input: OpenCaseInput, ctx: Ctx): { case: Case; events: AuditDraft[] } {
  const { type, person } = input;
  const wf = WORKFLOWS[type];
  const steps = wf.steps.map(blankStep);
  const actions: CaseAction[] = [];
  let n = 0;
  const add = (entitlementId: string, op: 'grant' | 'revoke', extra: Partial<CaseAction> = {}) => {
    const ent = entitlement(ctx.catalog, entitlementId);
    const needsApproval = op === 'grant' && ent.sensitivity !== 'standard';
    actions.push({
      id: `${input.id}-a${++n}`,
      entitlementId,
      op,
      stepId: actionStep(type, op, ent.kind),
      status: needsApproval ? 'awaiting-approval' : 'pending',
      ...extra,
    });
  };

  let migration: Case['migration'];
  const site = input.toSite ?? person.site;
  if (type === 'joiner') {
    const roleId = input.toRoleId ?? person.roleId;
    for (const id of resolvedIds(roleId, site, ctx.templates, ctx.catalog)) add(id, 'grant');
  } else if (type === 'mover') {
    if (!input.toRoleId) throw new Error('A mover case needs a new role');
    const diff = moverDiff(person, input.toRoleId, site, ctx);
    for (const d of diff.add) add(d.entitlement.id, 'grant');
    for (const d of diff.remove) add(d.entitlement.id, 'revoke', d.adHoc ? { adHoc: true } : {});
    const change = deviceChange(diff);
    if (change) {
      migration = {
        fromDevice: change.from,
        toDevice: change.to,
        stages: MIGRATION_STAGES.map((s) => ({ id: s.id, status: 'pending' as const })),
      };
    } else {
      // No device move: accessories are handed out or collected with the access changes.
      for (const a of actions) {
        if (a.stepId === 'device-migration') a.stepId = a.op === 'grant' ? 'grant' : 'remove';
      }
      const s = steps.find((x) => x.id === 'device-migration');
      if (s) {
        s.status = 'skipped';
        s.skipReason = 'Both roles use the same primary device';
      }
    }
  } else {
    for (const id of person.grants) {
      if (entitlement(ctx.catalog, id).kind !== 'training') add(id, 'revoke');
    }
  }

  const c: Case = {
    id: input.id,
    type,
    personId: person.id,
    openedAt: input.openedAt,
    effectiveDate: input.effectiveDate,
    ...(type === 'mover' ? { fromRoleId: person.roleId, toRoleId: input.toRoleId } : {}),
    ...(type === 'joiner' ? { toRoleId: input.toRoleId ?? person.roleId } : {}),
    ...(type === 'leaver'
      ? { fromRoleId: person.roleId, termination: input.termination ?? 'voluntary' }
      : {}),
    steps,
    actions,
    baselineGrants: type === 'joiner' ? [] : [...person.grants],
    site,
    ...(migration ? { migration } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
  const approvals = actions.filter((a) => a.status === 'awaiting-approval').length;
  const summary =
    type === 'leaver'
      ? `${actions.length} items to revoke, last day ${input.effectiveDate}`
      : `${actions.filter((a) => a.op === 'grant').length} to grant, ${
          actions.filter((a) => a.op === 'revoke').length
        } to remove, ${approvals} need approval, effective ${input.effectiveDate}`;
  return {
    case: c,
    events: [
      {
        at: input.openedAt,
        actor: input.actor,
        caseId: c.id,
        personId: person.id,
        action: `${type}.opened`,
        detail: summary,
      },
    ],
  };
}

export type StepView = {
  def: StepDef;
  state: StepState;
  status: 'locked' | 'ready' | 'in-progress' | 'blocked' | 'done' | 'skipped';
  sla: SlaStatus;
  actions: CaseAction[];
  awaitingApproval: number;
  openActions: number;
};

export interface CaseView {
  case: Case;
  steps: StepView[];
  done: number;
  total: number;
  breached: StepView[];
  dueSoon: StepView[];
  active: StepView[];
  closed: boolean;
}

const finished = (s: StepState) => s.status === 'done' || s.status === 'skipped';

export function stepDef(c: Case, stepId: string): StepDef {
  const d = WORKFLOWS[c.type].steps.find((s) => s.id === stepId);
  if (!d) throw new Error(`Unknown step "${stepId}" for a ${c.type} case`);
  return d;
}

export function stepDue(c: Case, def: StepDef): string {
  const rule = c.termination === 'involuntary' && def.slaInvoluntary ? def.slaInvoluntary : def.sla;
  return dueAt(rule, c.openedAt, c.effectiveDate);
}

/** Derived state of every step at `now`: locked, ready, blocked, SLA, open actions. */
export function viewCase(c: Case, now: string): CaseView {
  const wf = WORKFLOWS[c.type];
  const done = new Set(c.steps.filter(finished).map((s) => s.id));
  const steps: StepView[] = wf.steps.map((def) => {
    const state = c.steps.find((s) => s.id === def.id) ?? blankStep(def);
    const actions = c.actions.filter((a) =>
      def.approvals ? a.status === 'awaiting-approval' || !!a.decidedAt : a.stepId === def.id,
    );
    const own = c.actions.filter((a) => a.stepId === def.id);
    const status: StepView['status'] =
      state.status === 'done'
        ? 'done'
        : state.status === 'skipped'
          ? 'skipped'
          : !isUnlocked(def, done)
            ? 'locked'
            : state.blocker
              ? 'blocked'
              : state.status === 'in-progress'
                ? 'in-progress'
                : 'ready';
    return {
      def,
      state,
      status,
      sla: slaStatus(stepDue(c, def), now, state.completedAt, state.status === 'skipped'),
      actions,
      awaitingApproval: def.approvals
        ? c.actions.filter((a) => a.status === 'awaiting-approval').length
        : own.filter((a) => a.status === 'awaiting-approval').length,
      openActions: own.filter((a) => a.status === 'pending').length,
    };
  });
  const open = steps.filter((s) => s.status !== 'done' && s.status !== 'skipped');
  return {
    case: c,
    steps,
    done: steps.length - open.length,
    total: steps.length,
    breached: open.filter((s) => s.sla.state === 'breached'),
    dueSoon: open.filter((s) => s.sla.state === 'due-soon'),
    active: open.filter((s) => s.status !== 'locked'),
    closed: !!c.closedAt,
  };
}

export type Result = { ok: true; case: Case; events: AuditDraft[] } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });

function withStep(c: Case, stepId: string, patch: (s: StepState) => StepState): Case {
  return { ...c, steps: c.steps.map((s) => (s.id === stepId ? patch(s) : s)) };
}

function guardOpen(c: Case, stepId: string): string | null {
  if (c.closedAt) return 'This case is closed.';
  const def = WORKFLOWS[c.type].steps.find((s) => s.id === stepId);
  if (!def) return `Unknown step "${stepId}".`;
  const state = c.steps.find((s) => s.id === stepId);
  if (state && finished(state)) return `"${def.title}" is already finished.`;
  const done = new Set(c.steps.filter(finished).map((s) => s.id));
  const waiting = def.dependsOn.filter((d) => !done.has(d));
  if (waiting.length) {
    const names = waiting.map((w) => stepDef(c, w).title);
    return `"${def.title}" is waiting for: ${names.join(', ')}.`;
  }
  return null;
}

const ev = (c: Case, at: string, actor: string, action: string, detail: string): AuditDraft => ({
  at,
  actor,
  caseId: c.id,
  personId: c.personId,
  action,
  detail,
});

export function startStep(c: Case, stepId: string, actor: string, now: string): Result {
  const err = guardOpen(c, stepId);
  if (err) return fail(err);
  const state = c.steps.find((s) => s.id === stepId);
  if (state?.status === 'in-progress') return fail('Already in progress.');
  const next = withStep(c, stepId, (s) => ({ ...s, status: 'in-progress', startedAt: now }));
  return { ok: true, case: next, events: [ev(c, now, actor, 'step.started', stepDef(c, stepId).title)] };
}

export function toggleChecklist(c: Case, stepId: string, index: number, actor: string, now: string): Result {
  const err = guardOpen(c, stepId);
  if (err) return fail(err);
  const def = stepDef(c, stepId);
  const item = def.checklist?.[index];
  if (item === undefined) return fail('No such checklist item.');
  let value = false;
  const next = withStep(c, stepId, (s) => {
    const checked = [...s.checked];
    value = !checked[index];
    checked[index] = value;
    return {
      ...s,
      checked,
      status: s.status === 'todo' ? 'in-progress' : s.status,
      startedAt: s.startedAt ?? now,
    };
  });
  return {
    ok: true,
    case: next,
    events: [ev(c, now, actor, value ? 'checklist.ticked' : 'checklist.unticked', `${def.title}: ${item}`)],
  };
}

export function decideApproval(
  c: Case,
  actionId: string,
  approve: boolean,
  actor: string,
  now: string,
  ctx: Ctx,
): Result {
  const approvalStep = WORKFLOWS[c.type].steps.find((s) => s.approvals);
  if (!approvalStep) return fail('This workflow has no approval step.');
  const err = guardOpen(c, approvalStep.id);
  if (err) return fail(err);
  const action = c.actions.find((a) => a.id === actionId);
  if (!action) return fail('Unknown action.');
  if (action.status !== 'awaiting-approval') return fail('This item is not waiting for approval.');
  const label = entitlementLabel(entitlement(ctx.catalog, action.entitlementId));
  const next: Case = {
    ...c,
    actions: c.actions.map((a) =>
      a.id === actionId
        ? { ...a, status: approve ? 'pending' : 'denied', decidedBy: actor, decidedAt: now }
        : a,
    ),
  };
  const started = withStep(next, approvalStep.id, (s) =>
    s.status === 'todo' ? { ...s, status: 'in-progress', startedAt: now } : s,
  );
  return {
    ok: true,
    case: started,
    events: [ev(c, now, actor, approve ? 'approval.granted' : 'approval.denied', label)],
  };
}

export function completeAction(c: Case, actionId: string, actor: string, now: string, ctx: Ctx): Result {
  const action = c.actions.find((a) => a.id === actionId);
  if (!action) return fail('Unknown action.');
  const err = guardOpen(c, action.stepId);
  if (err) return fail(err);
  const state = c.steps.find((s) => s.id === action.stepId);
  if (state?.blocker) return fail(`Blocked: ${state.blocker.reason}`);
  if (action.status === 'awaiting-approval') return fail('Waiting for approval.');
  if (action.status === 'denied') return fail('Approval was denied; nothing to do.');
  if (action.status === 'done') return fail('Already done.');
  const label = entitlementLabel(entitlement(ctx.catalog, action.entitlementId));
  let next: Case = {
    ...c,
    actions: c.actions.map((a) =>
      a.id === actionId ? { ...a, status: 'done', doneAt: now, doneBy: actor } : a,
    ),
  };
  next = withStep(next, action.stepId, (s) =>
    s.status === 'todo' ? { ...s, status: 'in-progress', startedAt: now } : s,
  );
  return {
    ok: true,
    case: next,
    events: [ev(c, now, actor, action.op === 'grant' ? 'access.granted' : 'access.revoked', label)],
  };
}

/**
 * Finishes a step. Refused while it is locked or blocked, while any of its items wait for
 * approval, while approvals are undecided (approval step), or while the device migration has stages
 * left. Pending items and checklist ticks of the step are completed with it and logged one by one.
 */
export function completeStep(c: Case, stepId: string, actor: string, now: string, ctx: Ctx): Result {
  const err = guardOpen(c, stepId);
  if (err) return fail(err);
  const def = stepDef(c, stepId);
  const state = c.steps.find((s) => s.id === stepId);
  if (state?.blocker) return fail(`Blocked: ${state.blocker.reason}`);
  if (def.approvals) {
    const undecided = c.actions.filter((a) => a.status === 'awaiting-approval').length;
    if (undecided)
      return fail(`${undecided} item${undecided === 1 ? '' : 's'} still need an approval decision.`);
  }
  const own = c.actions.filter((a) => a.stepId === stepId);
  const waiting = own.filter((a) => a.status === 'awaiting-approval').length;
  if (waiting) return fail(`${waiting} item${waiting === 1 ? ' is' : 's are'} waiting for approval.`);
  if (def.deviceMigration && c.migration) {
    const left = c.migration.stages.filter((s) => s.status !== 'done');
    if (left.length)
      return fail(`Device migration has ${left.length} stage${left.length === 1 ? '' : 's'} left.`);
  }

  const events: AuditDraft[] = [];
  const actions = c.actions.map((a) => {
    if (a.stepId !== stepId || a.status !== 'pending') return a;
    events.push(
      ev(
        c,
        now,
        actor,
        a.op === 'grant' ? 'access.granted' : 'access.revoked',
        entitlementLabel(entitlement(ctx.catalog, a.entitlementId)),
      ),
    );
    return { ...a, status: 'done' as const, doneAt: now, doneBy: actor };
  });
  let next: Case = withStep({ ...c, actions }, stepId, (s) => ({
    ...s,
    status: 'done',
    startedAt: s.startedAt ?? now,
    completedAt: now,
    completedBy: actor,
    checked: s.checked.map(() => true),
  }));
  const due = stepDue(c, def);
  const late = new Date(now).getTime() > new Date(due).getTime();
  events.push(ev(c, now, actor, 'step.completed', `${def.title}${late ? ' (after SLA)' : ''}`));
  if (next.steps.every(finished)) {
    next = { ...next, closedAt: now };
    events.push(ev(c, now, actor, `${c.type}.closed`, 'All steps finished'));
  }
  return { ok: true, case: next, events };
}

export function raiseBlocker(c: Case, stepId: string, reason: string, actor: string, now: string): Result {
  const err = guardOpen(c, stepId);
  if (err && !err.includes('waiting for')) return fail(err);
  const text = reason.trim();
  if (text.length < 4) return fail('Describe what is blocking this step.');
  const next = withStep(c, stepId, (s) => ({
    ...s,
    blocker: { reason: text, raisedAt: now, raisedBy: actor },
  }));
  return {
    ok: true,
    case: next,
    events: [ev(c, now, actor, 'blocker.raised', `${stepDef(c, stepId).title}: ${text}`)],
  };
}

export function clearBlocker(c: Case, stepId: string, actor: string, now: string): Result {
  const state = c.steps.find((s) => s.id === stepId);
  if (!state?.blocker) return fail('No blocker to clear.');
  const next = withStep(c, stepId, (s) => {
    const { blocker: _b, ...rest } = s;
    return rest;
  });
  return {
    ok: true,
    case: next,
    events: [ev(c, now, actor, 'blocker.cleared', `${stepDef(c, stepId).title}: ${state.blocker.reason}`)],
  };
}

const stageLabel = (id: MigrationStageId) => MIGRATION_STAGES.find((s) => s.id === id)?.label ?? id;

/** Marks a migration stage done. Stages run in order; a failed stage can be retried. */
export function advanceMigration(c: Case, stageId: MigrationStageId, actor: string, now: string): Result {
  if (!c.migration) return fail('This case has no device migration.');
  const step = WORKFLOWS[c.type].steps.find((s) => s.deviceMigration);
  if (!step) return fail('No migration step.');
  const err = guardOpen(c, step.id);
  if (err) return fail(err);
  const idx = c.migration.stages.findIndex((s) => s.id === stageId);
  if (idx < 0) return fail('Unknown stage.');
  const stage = c.migration.stages[idx];
  if (stage?.status === 'done') return fail('Stage already done.');
  const before = c.migration.stages.slice(0, idx).find((s) => s.status !== 'done');
  if (before) return fail(`Finish "${stageLabel(before.id)}" first.`);
  const stages = c.migration.stages.map((s) =>
    s.id === stageId ? { ...s, status: 'done' as const, at: now, by: actor } : s,
  );
  let next: Case = { ...c, migration: { ...c.migration, stages } };
  const events = [ev(c, now, actor, 'migration.stage', `${stageLabel(stageId)} done`)];
  const state = next.steps.find((s) => s.id === step.id);
  next = withStep(next, step.id, (s) => {
    const base = {
      ...s,
      status: s.status === 'todo' ? ('in-progress' as const) : s.status,
      startedAt: s.startedAt ?? now,
    };
    if (stage?.status === 'failed' && state?.blocker?.reason.startsWith(stageLabel(stageId))) {
      const { blocker: _b, ...rest } = base;
      return rest;
    }
    return base;
  });
  if (stage?.status === 'failed' && state?.blocker)
    events.push(ev(c, now, actor, 'blocker.cleared', state.blocker.reason));
  return { ok: true, case: next, events };
}

/** Records a failed stage and blocks the migration step until it passes. */
export function failMigration(
  c: Case,
  stageId: MigrationStageId,
  note: string,
  actor: string,
  now: string,
): Result {
  if (!c.migration) return fail('This case has no device migration.');
  const step = WORKFLOWS[c.type].steps.find((s) => s.deviceMigration);
  if (!step) return fail('No migration step.');
  const err = guardOpen(c, step.id);
  if (err) return fail(err);
  const idx = c.migration.stages.findIndex((s) => s.id === stageId);
  const before = c.migration.stages.slice(0, idx).find((s) => s.status !== 'done');
  if (before) return fail(`Finish "${stageLabel(before.id)}" first.`);
  if (note.trim().length < 4) return fail('Say what failed.');
  const stages = c.migration.stages.map((s) =>
    s.id === stageId ? { ...s, status: 'failed' as const, at: now, by: actor, note: note.trim() } : s,
  );
  const reason = `${stageLabel(stageId)} failed: ${note.trim()}`;
  const next = withStep({ ...c, migration: { ...c.migration, stages } }, step.id, (s) => ({
    ...s,
    status: s.status === 'todo' ? 'in-progress' : s.status,
    blocker: { reason, raisedAt: now, raisedBy: actor },
  }));
  return { ok: true, case: next, events: [ev(c, now, actor, 'migration.failed', reason)] };
}

/** Access the person holds according to this case: baseline plus done grants minus done revokes. */
export function grantsAfter(c: Case): string[] {
  const held = new Set(c.baselineGrants);
  for (const a of c.actions) {
    if (a.status !== 'done') continue;
    if (a.op === 'grant') held.add(a.entitlementId);
    else held.delete(a.entitlementId);
  }
  return [...held];
}

/** The person record as this case leaves it. */
export function personAfter(person: Person, c: Case): Person {
  const done = (id: string) => c.steps.find((s) => s.id === id)?.status === 'done';
  const grants = grantsAfter(c);
  if (c.type === 'joiner') {
    return { ...person, grants, status: done('day-one') ? 'active' : 'pre-start' };
  }
  if (c.type === 'mover') {
    return {
      ...person,
      grants,
      ...(done('grant') && c.toRoleId ? { roleId: c.toRoleId, site: c.site } : {}),
    };
  }
  return {
    ...person,
    grants,
    status: done('access-cut') ? 'departed' : person.status,
    endDate: c.effectiveDate,
  };
}

/** Open access items on a leaver: not yet revoked. */
export function openRevocations(c: Case): CaseAction[] {
  return c.actions.filter((a) => a.op === 'revoke' && a.status !== 'done');
}
