import { entitlement, type Catalog } from './catalog';
import { grantsAfter } from './cases';
import type { Case, Licence, Person } from './types';

const DAY = 86_400_000;

/** Cost of one seat for one day, from the monthly price (12 months over 365 days). */
export const dailyCost = (l: Licence) => (l.monthlyCost * 12) / 365;

export const roundMoney = (n: number) => Math.round(n * 100) / 100;

/** Licence ids consumed by a set of entitlements (one seat per licence, however many levels use it). */
export function licencesHeld(grants: readonly string[], catalog: Catalog): Set<string> {
  const out = new Set<string>();
  for (const g of grants) {
    const lic = entitlement(catalog, g).licenceId;
    if (lic) out.add(lic);
  }
  return out;
}

export interface FreedSeat {
  licenceId: string;
  caseId: string;
  personId: string;
  at: string;
}

/**
 * Seats a case has handed back: licences the person held when it opened and no longer holds.
 * A level change inside one system (MA to nursing in the EHR) keeps the seat, so it frees nothing.
 * The date is when the last revoke for that licence was done.
 */
export function freedSeats(c: Case, catalog: Catalog): FreedSeat[] {
  const before = licencesHeld(c.baselineGrants, catalog);
  // A licence the case is still going to grant (pending or awaiting approval) is not freed: the
  // seat is only between levels.
  const coming = c.actions
    .filter((a) => a.op === 'grant' && (a.status === 'pending' || a.status === 'awaiting-approval'))
    .map((a) => a.entitlementId);
  const after = licencesHeld([...grantsAfter(c), ...coming], catalog);
  const out: FreedSeat[] = [];
  for (const lic of before) {
    if (after.has(lic)) continue;
    const dates = c.actions
      .filter(
        (a) =>
          a.op === 'revoke' && a.status === 'done' && entitlement(catalog, a.entitlementId).licenceId === lic,
      )
      .map((a) => a.doneAt ?? '')
      .sort();
    const at = dates[dates.length - 1];
    if (at) out.push({ licenceId: lic, caseId: c.id, personId: c.personId, at });
  }
  return out;
}

export interface Leak {
  licenceId: string;
  personId: string;
  caseId: string;
  days: number;
  cost: number;
}

/**
 * Seats still assigned to someone whose last day has passed. Cost accrues per whole day after the
 * end of the last working day (17:00).
 */
export function leaks(
  cases: readonly Case[],
  licences: readonly Licence[],
  catalog: Catalog,
  now: string,
): Leak[] {
  const byId = new Map(licences.map((l) => [l.id, l]));
  const out: Leak[] = [];
  for (const c of cases) {
    if (c.type !== 'leaver') continue;
    const end = new Date(`${c.effectiveDate}T17:00:00.000Z`).getTime();
    const days = Math.floor((new Date(now).getTime() - end) / DAY);
    if (days < 0 || new Date(now).getTime() <= end) continue;
    for (const lic of licencesHeld(grantsAfter(c), catalog)) {
      const l = byId.get(lic);
      if (!l) continue;
      out.push({
        licenceId: lic,
        personId: c.personId,
        caseId: c.id,
        days,
        cost: roundMoney(days * dailyCost(l)),
      });
    }
  }
  return out;
}

export interface LicenceRow {
  licence: Licence;
  assigned: number;
  available: number;
  /** Seats open joiner and mover cases still need to grant. */
  demand: number;
  /** Seats to buy because demand is more than the free pool. */
  purchaseNeeded: number;
  /** Free seats nobody is waiting for: cut them at the next renewal. */
  surplus: number;
  reclaimed: number;
  /** Monthly value of reclaimed seats. */
  reclaimedMonthly: number;
  /** Reclaimed seats that pending joiners will reuse, priced as a year of avoided purchases. */
  avoidedAnnual: number;
  /** Annual saving from cutting the surplus, and when that saving can start. */
  cutAnnual: number;
  cutFrom: string;
  leakSeats: number;
  leakCost: number;
}

export interface ReclaimReport {
  rows: LicenceRow[];
  freed: FreedSeat[];
  leaks: Leak[];
  totals: {
    reclaimed: number;
    reclaimedMonthly: number;
    reclaimedAnnual: number;
    avoidedAnnual: number;
    cutAnnual: number;
    leakSeats: number;
    leakCost: number;
    purchaseNeeded: number;
  };
}

/** First day of the month after `now` (when a monthly plan can drop seats). */
export function nextMonthStart(now: string): string {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

/**
 * Licence position and the money in it.
 * - assigned: active and pre-start people holding the licence (departed people are counted as leaks).
 * - reclaimed: seats freed by leaver and mover cases in the last `windowDays`.
 * - demand: pending grants on open cases for people who do not already hold the licence.
 */
export function reclaimReport(
  licences: readonly Licence[],
  people: readonly Person[],
  cases: readonly Case[],
  catalog: Catalog,
  now: string,
  windowDays = 90,
): ReclaimReport {
  const since = new Date(now).getTime() - windowDays * DAY;
  const freed = cases
    .flatMap((c) => freedSeats(c, catalog))
    .filter((f) => {
      const t = new Date(f.at).getTime();
      return t >= since && t <= new Date(now).getTime();
    });
  const leakList = leaks(cases, licences, catalog, now);
  const personById = new Map(people.map((p) => [p.id, p]));

  const rows = licences.map((l): LicenceRow => {
    const assigned = people.filter(
      (p) => p.status !== 'departed' && licencesHeld(p.grants, catalog).has(l.id),
    ).length;
    const leakRows = leakList.filter((x) => x.licenceId === l.id);
    const holdingDeparted = people.filter(
      (p) => p.status === 'departed' && licencesHeld(p.grants, catalog).has(l.id),
    ).length;
    const available = Math.max(0, l.seats - assigned - holdingDeparted);
    const demandPeople = new Set<string>();
    for (const c of cases) {
      if (c.closedAt || c.type === 'leaver') continue;
      const person = personById.get(c.personId);
      const holds = person ? licencesHeld(person.grants, catalog).has(l.id) : false;
      if (holds) continue;
      const wants = c.actions.some(
        (a) =>
          a.op === 'grant' &&
          (a.status === 'pending' || a.status === 'awaiting-approval') &&
          entitlement(catalog, a.entitlementId).licenceId === l.id,
      );
      if (wants) demandPeople.add(c.personId);
    }
    const demand = demandPeople.size;
    const reclaimed = freed.filter((f) => f.licenceId === l.id).length;
    const surplus = Math.max(0, available - demand);
    return {
      licence: l,
      assigned,
      available,
      demand,
      purchaseNeeded: Math.max(0, demand - available),
      surplus,
      reclaimed,
      reclaimedMonthly: roundMoney(reclaimed * l.monthlyCost),
      avoidedAnnual: roundMoney(Math.min(reclaimed, demand) * l.monthlyCost * 12),
      cutAnnual: roundMoney(surplus * l.monthlyCost * 12),
      cutFrom: l.billing === 'monthly' ? nextMonthStart(now) : l.renewal,
      leakSeats: leakRows.length,
      leakCost: roundMoney(leakRows.reduce((s, x) => s + x.cost, 0)),
    };
  });

  const sum = (f: (r: LicenceRow) => number) => roundMoney(rows.reduce((s, r) => s + f(r), 0));
  return {
    rows,
    freed,
    leaks: leakList,
    totals: {
      reclaimed: sum((r) => r.reclaimed),
      reclaimedMonthly: sum((r) => r.reclaimedMonthly),
      reclaimedAnnual: sum((r) => r.reclaimedMonthly * 12),
      avoidedAnnual: sum((r) => r.avoidedAnnual),
      cutAnnual: sum((r) => r.cutAnnual),
      leakSeats: sum((r) => r.leakSeats),
      leakCost: sum((r) => r.leakCost),
      purchaseNeeded: sum((r) => r.purchaseNeeded),
    },
  };
}
