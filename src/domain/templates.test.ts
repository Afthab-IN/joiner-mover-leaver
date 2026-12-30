import { describe, expect, it } from 'vitest';
import { CATALOG, ROLE_TEMPLATES } from './catalog';
import { linearize, resolveTemplate, resolvedIds, TemplateError, validateTemplates } from './templates';
import type { RoleTemplate } from './types';

const ids = (roleId: string, site: Parameters<typeof resolvedIds>[1] = 'asheville') =>
  resolvedIds(roleId, site, ROLE_TEMPLATES, CATALOG);

const t = (id: string, ext: string[], grants: string[] = [], excludes: string[] = []): RoleTemplate => ({
  id,
  name: id,
  extends: ext,
  grants,
  excludes,
});

describe('linearize', () => {
  it('puts parents before children, depth first in listed order', () => {
    expect(linearize('ma', ROLE_TEMPLATES)).toEqual(['base', 'clinical', 'frontline', 'ma']);
  });

  it('applies a shared ancestor once in diamond inheritance', () => {
    const order = linearize('ma', ROLE_TEMPLATES);
    expect(order.filter((x) => x === 'base')).toHaveLength(1);
  });

  it('reports the cycle path', () => {
    const list = [t('a', ['b']), t('b', ['c']), t('c', ['a'])];
    try {
      linearize('a', list);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TemplateError);
      expect((err as TemplateError).path).toEqual(['a', 'b', 'c', 'a']);
      expect((err as Error).message).toContain('a > b > c > a');
    }
  });

  it('rejects self inheritance and unknown parents', () => {
    expect(() => linearize('a', [t('a', ['a'])])).toThrow(/cycle/);
    expect(() => linearize('a', [t('a', ['ghost'])])).toThrow('extends unknown template "ghost"');
    expect(() => linearize('nope', [])).toThrow('Unknown role template "nope"');
  });
});

describe('resolveTemplate', () => {
  it('gives every role the base entitlements', () => {
    for (const role of ROLE_TEMPLATES.filter((r) => !r.abstract)) {
      const got = ids(role.id);
      expect(got, role.id).toContain('group.all-staff');
      expect(got, role.id).toContain('trn.hipaa');
      expect(got, role.id).toContain('app.lockbox');
    }
  });

  it('resolves the site placeholder to the person site group', () => {
    expect(ids('nurse', 'knoxville')).toContain('group.site.knoxville');
    expect(ids('nurse', 'knoxville')).not.toContain('group.site.*');
    expect(ids('biller', 'remote')).toContain('group.site.remote');
  });

  it('keeps one level per system, the most specific template wins', () => {
    const nurse = ids('nurse');
    expect(nurse).toContain('app.chartwell.nursing');
    expect(nurse).not.toContain('app.chartwell.read');
    const resolved = resolveTemplate('nurse', 'asheville', ROLE_TEMPLATES, CATALOG);
    const ehr = resolved.entitlements.find((e) => e.entitlement.id === 'app.chartwell.nursing');
    expect(ehr?.source).toBe('nurse');
    expect(ehr?.replaced).toBe('app.chartwell.read');
  });

  it('lets a later parent override an earlier one (frontline F3 replaces base E3 for MAs)', () => {
    const ma = ids('ma');
    expect(ma).toContain('app.m365.f3');
    expect(ma).not.toContain('app.m365.e3');
    expect(ids('nurse')).toContain('app.m365.e3');
  });

  it('applies excludes to inherited grants', () => {
    expect(ids('nurse')).toContain('trn.chartwell-clinical');
    expect(ids('manager')).not.toContain('trn.chartwell-clinical');
  });

  it('excludes by system name remove every level of it', () => {
    const list = [t('p', [], ['app.chartwell.read', 'app.relay']), t('c', ['p'], [], ['chartwell'])];
    expect(resolvedIds('c', 'boone', list, CATALOG)).toEqual(['app.relay']);
  });

  it('a child can grant back something its parent excluded', () => {
    const list = [
      t('g', [], ['app.relay']),
      t('p', ['g'], [], ['app.relay']),
      t('c', ['p'], ['app.relay']),
    ];
    expect(resolvedIds('p', 'boone', list, CATALOG)).toEqual([]);
    expect(resolvedIds('c', 'boone', list, CATALOG)).toEqual(['app.relay']);
  });

  it('never returns duplicates and credits a repeated grant to the most specific template', () => {
    const list = [t('p', [], ['app.efax']), t('c', ['p'], ['app.efax'])];
    const r = resolveTemplate('c', 'boone', list, CATALOG);
    expect(r.entitlements).toHaveLength(1);
    expect(r.entitlements[0]?.source).toBe('c');
    for (const role of ROLE_TEMPLATES) {
      const got = ids(role.id);
      expect(new Set(got).size, role.id).toBe(got.length);
    }
  });

  it('rejects unknown entitlement ids', () => {
    expect(() => resolvedIds('x', 'boone', [t('x', [], ['app.nope'])], CATALOG)).toThrow('unknown entitlement "app.nope"');
  });

  it('gives each job role exactly one primary EHR level when it has EHR access', () => {
    for (const role of ROLE_TEMPLATES.filter((r) => !r.abstract)) {
      const levels = ids(role.id).filter((id) => id.startsWith('app.chartwell.'));
      expect(levels.length, role.id).toBeLessThanOrEqual(1);
    }
  });
});

describe('validateTemplates', () => {
  it('finds no problems in the shipped templates', () => {
    expect(validateTemplates(ROLE_TEMPLATES, CATALOG)).toEqual([]);
  });

  it('collects duplicates, cycles and unknown grants without throwing', () => {
    const problems = validateTemplates(
      [t('a', ['b']), t('b', ['a']), t('d', []), t('d', []), t('z', [], ['app.ghost'])],
      CATALOG,
    );
    expect(problems.some((p) => p.includes('Duplicate template id "d"'))).toBe(true);
    expect(problems.some((p) => p.includes('cycle'))).toBe(true);
    expect(problems.some((p) => p.includes('app.ghost'))).toBe(true);
  });
});
