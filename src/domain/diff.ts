import { entitlement, type Catalog } from './catalog';
import type { Entitlement } from './types';

export interface DiffItem {
  entitlement: Entitlement;
  /** Add needs approval when the entitlement is elevated or restricted. */
  requiresApproval: boolean;
  approver?: string;
  /** Same system, different level: the id on the other side of the change. */
  levelChange?: { from: string; to: string };
  /** Held now but not part of the old role: someone granted it by hand. */
  adHoc?: boolean;
}

export interface AccessDiff {
  add: DiffItem[];
  remove: DiffItem[];
  keep: DiffItem[];
}

const kindOrder = { licence: 0, app: 1, group: 2, hardware: 3, training: 4 } as const;
const sortItems = (items: DiffItem[]) =>
  items.sort(
    (a, b) =>
      kindOrder[a.entitlement.kind] - kindOrder[b.entitlement.kind] ||
      a.entitlement.name.localeCompare(b.entitlement.name) ||
      a.entitlement.id.localeCompare(b.entitlement.id),
  );

/**
 * Compares what a person holds today with what their new role should hold.
 * - add: in the new role, not held.
 * - remove: held, not in the new role. This includes ad hoc grants that were never part of the old
 *   role; a role change is when privilege creep gets cleaned up, so they are flagged.
 * - keep: held and in the new role. No action, no approval.
 * Completed training is history, not access, so it is never removed.
 */
export function diffAccess(
  current: readonly string[],
  target: readonly string[],
  oldRole: readonly string[],
  catalog: Catalog,
): AccessDiff {
  const held = new Set(current);
  const want = new Set(target);
  const fromRole = new Set(oldRole);
  const add: DiffItem[] = [];
  const remove: DiffItem[] = [];
  const keep: DiffItem[] = [];

  const systemPeer = (ent: Entitlement, pool: Set<string>): string | undefined => {
    if (!ent.system) return undefined;
    for (const id of pool) {
      if (id !== ent.id && entitlement(catalog, id).system === ent.system) return id;
    }
    return undefined;
  };

  for (const id of want) {
    const ent = entitlement(catalog, id);
    if (held.has(id)) {
      keep.push({ entitlement: ent, requiresApproval: false });
      continue;
    }
    const peer = systemPeer(ent, held);
    const needs = ent.sensitivity !== 'standard';
    add.push({
      entitlement: ent,
      requiresApproval: needs,
      ...(needs && ent.approver ? { approver: ent.approver } : {}),
      ...(peer ? { levelChange: { from: peer, to: id } } : {}),
    });
  }

  for (const id of held) {
    if (want.has(id)) continue;
    const ent = entitlement(catalog, id);
    if (ent.kind === 'training') {
      keep.push({ entitlement: ent, requiresApproval: false });
      continue;
    }
    const peer = systemPeer(ent, want);
    remove.push({
      entitlement: ent,
      requiresApproval: false,
      ...(peer ? { levelChange: { from: id, to: peer } } : {}),
      ...(fromRole.has(id) ? {} : { adHoc: true }),
    });
  }

  return { add: sortItems(add), remove: sortItems(remove), keep: sortItems(keep) };
}

/** Devices a person works on all day. Accessories (badge, headset, phone, tablet) are not. */
export const PRIMARY_DEVICES = [
  'hw.shared-workstation',
  'hw.clinical-laptop',
  'hw.frontdesk-pc',
  'hw.laptop',
  'hw.macbook',
] as const;

const isPrimary = (id: string) => (PRIMARY_DEVICES as readonly string[]).includes(id);

/**
 * The new role puts the person on a different primary device, so their data and profile have to
 * move: that is the device migration sub-flow. Returns the from/to pair, or null.
 */
export function deviceChange(diff: AccessDiff): { from: string; to: string } | null {
  const to = diff.add.find((d) => isPrimary(d.entitlement.id));
  if (!to) return null;
  const from = diff.remove.find((d) => isPrimary(d.entitlement.id));
  return { from: from ? from.entitlement.id : 'none', to: to.entitlement.id };
}
