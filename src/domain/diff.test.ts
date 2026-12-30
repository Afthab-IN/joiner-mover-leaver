import { describe, expect, it } from 'vitest';
import { CATALOG, ROLE_TEMPLATES } from './catalog';
import { deviceChange, diffAccess } from './diff';
import { resolvedIds } from './templates';

const role = (id: string, site: Parameters<typeof resolvedIds>[1] = 'greenville') =>
  resolvedIds(id, site, ROLE_TEMPLATES, CATALOG);
const idsOf = (items: { entitlement: { id: string } }[]) => items.map((i) => i.entitlement.id).sort();

describe('diffAccess', () => {
  const ma = role('ma');
  const nurse = role('nurse');
  const d = diffAccess(ma, nurse, ma, CATALOG);

  it('splits access into add, remove and keep with no overlap and nothing lost', () => {
    const all = [...idsOf(d.add), ...idsOf(d.remove), ...idsOf(d.keep)];
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all)).toEqual(new Set([...ma, ...nurse]));
  });

  it('adds what the new role has and the person lacks', () => {
    expect(idsOf(d.add)).toEqual(
      ['app.chartwell.nursing', 'app.efax', 'app.m365.e3', 'hw.clinical-laptop', 'hw.tablet'].sort(),
    );
  });

  it('removes what the new role does not include', () => {
    expect(idsOf(d.remove)).toEqual(['app.chartwell.ma', 'app.m365.f3', 'hw.shared-workstation'].sort());
  });

  it('keeps shared access without approval', () => {
    expect(idsOf(d.keep)).toContain('group.clinical');
    expect(idsOf(d.keep)).toContain('group.site.greenville');
    expect(d.keep.every((k) => !k.requiresApproval)).toBe(true);
  });

  it('marks a level change inside one system on both sides', () => {
    const add = d.add.find((x) => x.entitlement.id === 'app.chartwell.nursing');
    const rem = d.remove.find((x) => x.entitlement.id === 'app.chartwell.ma');
    expect(add?.levelChange).toEqual({ from: 'app.chartwell.ma', to: 'app.chartwell.nursing' });
    expect(rem?.levelChange).toEqual({ from: 'app.chartwell.ma', to: 'app.chartwell.nursing' });
  });

  it('requires approval only for elevated or restricted additions, naming the approver', () => {
    const nursing = d.add.find((x) => x.entitlement.id === 'app.chartwell.nursing');
    expect(nursing?.requiresApproval).toBe(true);
    expect(nursing?.approver).toBe('Clinical Director');
    expect(d.add.find((x) => x.entitlement.id === 'hw.tablet')?.requiresApproval).toBe(false);
    expect(d.remove.every((r) => !r.requiresApproval)).toBe(true);
  });

  it('flags ad hoc grants that were never part of the old role for removal', () => {
    const held = [...ma, 'group.vpn'];
    const withExtra = diffAccess(held, nurse, ma, CATALOG);
    const vpn = withExtra.remove.find((x) => x.entitlement.id === 'group.vpn');
    expect(vpn?.adHoc).toBe(true);
    expect(withExtra.remove.find((x) => x.entitlement.id === 'app.chartwell.ma')?.adHoc).toBeUndefined();
  });

  it('keeps an ad hoc grant that the new role includes', () => {
    const held = [...ma, 'app.efax'];
    const r = diffAccess(held, nurse, ma, CATALOG);
    expect(idsOf(r.keep)).toContain('app.efax');
    expect(idsOf(r.add)).not.toContain('app.efax');
  });

  it('never removes completed training', () => {
    const r = diffAccess(role('front-desk'), role('biller', 'remote'), role('front-desk'), CATALOG);
    expect(idsOf(r.remove).filter((x) => x.startsWith('trn.'))).toEqual([]);
    expect(idsOf(r.keep)).toContain('trn.pci');
  });

  it('a move to the same role at another site only swaps the site group', () => {
    const r = diffAccess(role('nurse', 'durham'), role('nurse', 'boone'), role('nurse', 'durham'), CATALOG);
    expect(idsOf(r.add)).toEqual(['group.site.boone']);
    expect(idsOf(r.remove)).toEqual(['group.site.durham']);
  });

  it('is empty when nothing changes', () => {
    const r = diffAccess(nurse, nurse, nurse, CATALOG);
    expect(r.add).toEqual([]);
    expect(r.remove).toEqual([]);
    expect(r.keep).toHaveLength(nurse.length);
  });

  it('orders items licence, app, group, hardware, training', () => {
    const kinds = d.add.map((x) => x.entitlement.kind);
    const order = ['licence', 'app', 'group', 'hardware', 'training'];
    expect([...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(kinds);
  });
});

describe('deviceChange', () => {
  it('detects a primary device swap', () => {
    const d = diffAccess(role('ma'), role('nurse'), role('ma'), CATALOG);
    expect(deviceChange(d)).toEqual({ from: 'hw.shared-workstation', to: 'hw.clinical-laptop' });
  });

  it('ignores accessories such as a phone', () => {
    const d = diffAccess(role('nurse'), role('provider'), role('nurse'), CATALOG);
    expect(idsOf(d.add)).toContain('hw.phone');
    expect(deviceChange(d)).toBeNull();
  });

  it('handles a role that had no primary device', () => {
    const d = diffAccess([], role('biller', 'remote'), [], CATALOG);
    expect(deviceChange(d)).toEqual({ from: 'none', to: 'hw.laptop' });
  });
});
