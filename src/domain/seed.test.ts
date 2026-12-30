import { describe, expect, it } from 'vitest';
import { verifyChain } from './audit';
import { viewCase } from './cases';
import { LICENCES } from './catalog';
import { reclaimReport } from './licences';
import { leaverExposure, lineHealth, privilegeCreep } from './risk';
import { anchorDay, CTX, generateSeed } from './seed';

describe('generateSeed', () => {
  const s = generateSeed('2026-12-30');

  it('is deterministic for the same day', () => {
    const again = generateSeed('2026-12-30');
    expect(again.people).toEqual(s.people);
    expect(again.audit.map((e) => e.hash)).toEqual(s.audit.map((e) => e.hash));
  });

  it('anchors a weekend visit to the next business day', () => {
    expect(anchorDay('2027-01-02')).toBe('2027-01-04');
    expect(generateSeed('2027-01-02').clock).toBe('2027-01-04T10:30:00.000Z');
  });

  it('builds the Cedarline headcount with unique ids, names and emails on .example', () => {
    const employed = s.people.filter((p) => p.status !== 'pre-start');
    expect(employed.length).toBeGreaterThanOrEqual(162);
    expect(new Set(s.people.map((p) => p.id)).size).toBe(s.people.length);
    expect(new Set(s.people.map((p) => p.name)).size).toBe(s.people.length);
    expect(s.people.every((p) => p.email.endsWith('@cedarlinehealth.example'))).toBe(true);
    const ids = new Set(s.people.map((p) => p.id));
    expect(s.people.every((p) => p.managerId === null || ids.has(p.managerId))).toBe(true);
  });

  it('opens joiner, mover and leaver cases, with closed history', () => {
    const open = s.cases.filter((c) => !c.closedAt);
    for (const type of ['joiner', 'mover', 'leaver'] as const) {
      expect(open.filter((c) => c.type === type).length, type).toBeGreaterThanOrEqual(4);
    }
    expect(s.cases.filter((c) => c.closedAt).length).toBeGreaterThanOrEqual(5);
    expect(new Set(s.cases.map((c) => c.personId)).size).toBe(s.cases.length);
  });

  it('writes an intact hash chain in time order', () => {
    expect(verifyChain(s.audit)).toEqual({ ok: true, count: s.audit.length });
    const times = s.audit.map((e) => e.at);
    expect([...times].sort()).toEqual(times);
    expect(s.audit.every((e) => e.at <= s.clock)).toBe(true);
  });

  it('tells the intended stories at the demo clock', () => {
    const exposure = leaverExposure(s.cases, s.clock, CTX.catalog);
    expect(exposure.map((e) => e.severity)).toEqual(['critical', 'high']);
    const creep = privilegeCreep(s.cases, s.clock, CTX.catalog);
    expect(creep.filter((c) => c.overdue)).toHaveLength(1);
    expect(lineHealth(s.cases, 'joiner', s.clock).status).toBe('minor');
    expect(lineHealth(s.cases, 'leaver', s.clock).status).toBe('severe');
    const blocked = s.cases.flatMap((c) => viewCase(c, s.clock).steps.filter((x) => x.status === 'blocked'));
    expect(blocked.map((b) => b.def.id).sort()).toEqual([
      'device-collect',
      'device-migration',
      'device-prep',
    ]);
  });

  it('has a licence position with reclaimed seats and some leakage', () => {
    const r = reclaimReport(LICENCES, s.people, s.cases, CTX.catalog, s.clock);
    expect(r.totals.reclaimed).toBeGreaterThan(10);
    expect(r.totals.leakSeats).toBeGreaterThan(0);
    for (const row of r.rows) expect(row.assigned, row.licence.id).toBeLessThanOrEqual(row.licence.seats);
  });
});
