import { describe, expect, it } from 'vitest';
import { LICENCES } from './catalog';
import { auditCsv, caseExport, exposureCsv, licenceCsv } from './export';
import { reclaimReport } from './licences';
import { leaverExposure } from './risk';
import { CTX, generateSeed } from './seed';

describe('exports', () => {
  const s = generateSeed('2026-12-30');
  const people = new Map(s.people.map((p) => [p.id, p]));
  const leaver = s.cases.find((c) => c.termination === 'involuntary')!;

  it('exports a case with steps, access, verified audit trail and no other cases', () => {
    const out = caseExport(leaver, people.get(leaver.personId), s.audit, s.clock, CTX.catalog);
    expect(out.case.id).toBe(leaver.id);
    expect(out.steps.find((x) => x.id === 'access-cut')?.sla).toBe('breached');
    expect(out.audit.chainVerified).toBe(true);
    expect(out.audit.events.length).toBeGreaterThan(0);
    expect(out.access.every((a) => a.op === 'revoke')).toBe(true);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  it('writes the audit CSV with a header and one row per event', () => {
    const csv = auditCsv(s.audit.slice(0, 3));
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('seq,time_utc,actor,case,person,action,detail,prev_hash,hash');
    expect(lines).toHaveLength(4);
  });

  it('writes risk and licence CSVs', () => {
    const exp = exposureCsv('leaver', leaverExposure(s.cases, s.clock, CTX.catalog), people, CTX.catalog);
    expect(exp).toContain(leaver.id);
    expect(exp).toContain('critical');
    const lic = licenceCsv(reclaimReport(LICENCES, s.people, s.cases, CTX.catalog, s.clock));
    expect(lic.trim().split('\r\n')).toHaveLength(LICENCES.length + 1);
  });
});
