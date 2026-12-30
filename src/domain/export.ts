import { eventsFor, verifyChain } from './audit';
import { entitlement, entitlementLabel, roleName, siteName, type Catalog } from './catalog';
import { viewCase } from './cases';
import { toCsv } from './csv';
import type { ReclaimReport } from './licences';
import type { Exposure } from './risk';
import type { AuditEvent, Case, Person } from './types';

/** Everything an auditor needs about one case, as plain JSON. */
export function caseExport(
  c: Case,
  person: Person | undefined,
  log: readonly AuditEvent[],
  now: string,
  catalog: Catalog,
) {
  const view = viewCase(c, now);
  const events = eventsFor(log, { caseId: c.id });
  const chain = verifyChain(log);
  return {
    exportedAt: now,
    case: {
      id: c.id,
      type: c.type,
      person: person ? { id: person.id, name: person.name, email: person.email } : { id: c.personId },
      fromRole: c.fromRoleId ? roleName(c.fromRoleId) : null,
      toRole: c.toRoleId ? roleName(c.toRoleId) : null,
      site: siteName(c.site),
      openedAt: c.openedAt,
      effectiveDate: c.effectiveDate,
      termination: c.termination ?? null,
      closedAt: c.closedAt ?? null,
    },
    steps: view.steps.map((s) => ({
      id: s.def.id,
      title: s.def.title,
      owner: s.def.owner,
      dependsOn: s.def.dependsOn,
      status: s.status,
      due: s.sla.due,
      sla: s.sla.state,
      completedAt: s.state.completedAt ?? null,
      completedBy: s.state.completedBy ?? null,
      blocker: s.state.blocker ?? null,
    })),
    access: c.actions.map((a) => ({
      entitlement: entitlementLabel(entitlement(catalog, a.entitlementId)),
      id: a.entitlementId,
      op: a.op,
      status: a.status,
      adHoc: !!a.adHoc,
      decidedBy: a.decidedBy ?? null,
      doneAt: a.doneAt ?? null,
      doneBy: a.doneBy ?? null,
    })),
    deviceMigration: c.migration ?? null,
    audit: {
      chainVerified: chain.ok,
      events: events.map((e) => ({
        seq: e.seq,
        at: e.at,
        actor: e.actor,
        action: e.action,
        detail: e.detail,
        hash: e.hash,
      })),
    },
  };
}

export function auditCsv(events: readonly AuditEvent[]): string {
  return toCsv([
    ['seq', 'time_utc', 'actor', 'case', 'person', 'action', 'detail', 'prev_hash', 'hash'],
    ...events.map((e) => [
      e.seq,
      e.at,
      e.actor,
      e.caseId,
      e.personId,
      e.action,
      e.detail,
      e.prevHash,
      e.hash,
    ]),
  ]);
}

export function exposureCsv(
  kind: 'leaver' | 'mover',
  list: readonly Exposure[],
  people: ReadonlyMap<string, Person>,
  catalog: Catalog,
): string {
  return toCsv([
    [
      'risk',
      'case',
      'person',
      'severity',
      'due_utc',
      'hours_overdue',
      'open_items',
      'restricted_items',
      'items',
    ],
    ...list.map((e) => [
      kind === 'leaver' ? 'Leaver access open past SLA' : 'Mover old access not removed',
      e.case.id,
      people.get(e.case.personId)?.name ?? e.case.personId,
      e.severity,
      e.dueAt,
      Math.round(e.hoursOverdue * 10) / 10,
      e.open.length,
      e.restricted,
      e.open.map((a) => entitlementLabel(entitlement(catalog, a.entitlementId))).join('; '),
    ]),
  ]);
}

export function licenceCsv(report: ReclaimReport): string {
  return toCsv([
    [
      'licence',
      'vendor',
      'billing',
      'monthly_cost',
      'seats',
      'assigned',
      'free',
      'pending_demand',
      'to_buy',
      'surplus',
      'reclaimed_90d',
      'reclaimed_monthly_value',
      'avoided_purchases_annual',
      'cut_surplus_annual',
      'cut_from',
      'leaking_seats',
      'leak_cost_to_date',
    ],
    ...report.rows.map((r) => [
      r.licence.name,
      r.licence.vendor,
      r.licence.billing,
      r.licence.monthlyCost,
      r.licence.seats,
      r.assigned,
      r.available,
      r.demand,
      r.purchaseNeeded,
      r.surplus,
      r.reclaimed,
      r.reclaimedMonthly,
      r.avoidedAnnual,
      r.cutAnnual,
      r.cutFrom,
      r.leakSeats,
      r.leakCost,
    ]),
  ]);
}
