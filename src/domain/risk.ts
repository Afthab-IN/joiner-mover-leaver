import { entitlement, type Catalog } from './catalog';
import { stepDef, stepDue, viewCase, type StepView } from './cases';
import type { Case, CaseAction, Sensitivity } from './types';

const HOUR = 3_600_000;

export interface Exposure {
  case: Case;
  /** Steps of this case past their SLA. */
  breachedSteps: StepView[];
  /** Access still held. */
  open: CaseAction[];
  restricted: number;
  /** Hours since the earliest breached access step was due (0 when not overdue yet). */
  hoursOverdue: number;
  /** When the overdue access was due. */
  dueAt: string;
  severity: 'critical' | 'high' | 'medium';
}

const rank: Record<Sensitivity, number> = { restricted: 0, elevated: 1, standard: 2 };

function sortOpen(actions: CaseAction[], catalog: Catalog) {
  return [...actions].sort(
    (a, b) =>
      rank[entitlement(catalog, a.entitlementId).sensitivity] -
      rank[entitlement(catalog, b.entitlementId).sensitivity],
  );
}

/**
 * Leavers whose access is still open after the SLA for cutting it. Sign-in not disabled after the
 * access-cut deadline is critical; app access left after the revoke deadline is high when any of it
 * is restricted, medium otherwise.
 */
export function leaverExposure(cases: readonly Case[], now: string, catalog: Catalog): Exposure[] {
  const out: Exposure[] = [];
  for (const c of cases) {
    if (c.type !== 'leaver' || c.closedAt) continue;
    const view = viewCase(c, now);
    const cut = view.steps.find((s) => s.def.id === 'access-cut');
    const revoke = view.steps.find((s) => s.def.id === 'revoke-apps');
    const cutLate = cut && cut.status !== 'done' && cut.sla.state === 'breached';
    const revokeLate = revoke && revoke.status !== 'done' && revoke.sla.state === 'breached';
    if (!cutLate && !revokeLate) continue;
    const open = sortOpen(
      c.actions.filter(
        (a) =>
          a.op === 'revoke' &&
          a.status !== 'done' &&
          entitlement(catalog, a.entitlementId).kind !== 'hardware',
      ),
      catalog,
    );
    const restricted = open.filter(
      (a) => entitlement(catalog, a.entitlementId).sensitivity === 'restricted',
    ).length;
    const due = cutLate ? stepDue(c, stepDef(c, 'access-cut')) : stepDue(c, stepDef(c, 'revoke-apps'));
    out.push({
      case: c,
      breachedSteps: view.breached,
      open,
      restricted,
      hoursOverdue: Math.max(0, (new Date(now).getTime() - new Date(due).getTime()) / HOUR),
      dueAt: due,
      severity: cutLate ? 'critical' : restricted > 0 ? 'high' : 'medium',
    });
  }
  return sortExposure(out);
}

/**
 * Movers who still hold access from their old role. Past the removal SLA it is privilege creep
 * (high when any of it is restricted). Before the SLA it is listed as "within SLA" so the team
 * can see what is coming.
 */
export function privilegeCreep(
  cases: readonly Case[],
  now: string,
  catalog: Catalog,
): (Exposure & { overdue: boolean })[] {
  const out: (Exposure & { overdue: boolean })[] = [];
  for (const c of cases) {
    if (c.type !== 'mover' || c.closedAt) continue;
    const open = sortOpen(
      c.actions.filter((a) => a.op === 'revoke' && a.status !== 'done' && a.status !== 'denied'),
      catalog,
    );
    if (open.length === 0) continue;
    const view = viewCase(c, now);
    const remove = view.steps.find((s) => s.def.id === 'remove');
    const due = stepDue(c, stepDef(c, 'remove'));
    const overdue = remove?.sla.state === 'breached';
    const restricted = open.filter(
      (a) => entitlement(catalog, a.entitlementId).sensitivity === 'restricted',
    ).length;
    out.push({
      case: c,
      breachedSteps: view.breached,
      open,
      restricted,
      hoursOverdue: Math.max(0, (new Date(now).getTime() - new Date(due).getTime()) / HOUR),
      dueAt: due,
      severity: overdue ? (restricted > 0 ? 'high' : 'medium') : 'medium',
      overdue,
    });
  }
  return sortExposure(out).sort((a, b) => Number(b.overdue) - Number(a.overdue));
}

const sevRank = { critical: 0, high: 1, medium: 2 } as const;
function sortExposure<T extends Exposure>(list: T[]): T[] {
  return list.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.hoursOverdue - a.hoursOverdue);
}

export interface LineHealth {
  open: number;
  breached: number;
  dueSoon: number;
  blocked: number;
  status: 'good' | 'minor' | 'severe';
  message: string;
}

/** Transit-style line status: good service, minor delays (due soon or blocked), severe delays (breaches). */
export function lineHealth(cases: readonly Case[], type: Case['type'], now: string): LineHealth {
  const open = cases.filter((c) => c.type === type && !c.closedAt);
  let breached = 0;
  let dueSoon = 0;
  let blocked = 0;
  for (const c of open) {
    const v = viewCase(c, now);
    breached += v.breached.length;
    dueSoon += v.dueSoon.length;
    blocked += v.steps.filter((s) => s.status === 'blocked').length;
  }
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (breached > 0) {
    return {
      open: open.length,
      breached,
      dueSoon,
      blocked,
      status: 'severe',
      message: `Severe delays: ${plural(breached, 'step')} past SLA`,
    };
  }
  if (dueSoon > 0 || blocked > 0) {
    const parts = [
      dueSoon ? `${plural(dueSoon, 'step')} due within 4 hours` : '',
      blocked ? `${plural(blocked, 'blocker')}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    return {
      open: open.length,
      breached,
      dueSoon,
      blocked,
      status: 'minor',
      message: `Minor delays: ${parts}`,
    };
  }
  return {
    open: open.length,
    breached,
    dueSoon,
    blocked,
    status: 'good',
    message: open.length ? 'Good service' : 'Good service, no open cases',
  };
}
