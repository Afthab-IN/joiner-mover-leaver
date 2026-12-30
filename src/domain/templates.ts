import { entitlement, SITE_GROUP, type Catalog } from './catalog';
import type { Entitlement, RoleTemplate, SiteId } from './types';

export interface ResolvedEntitlement {
  entitlement: Entitlement;
  /** Template that granted it (the most specific one, after overrides). */
  source: string;
  /** Inherited level this one replaced, if any. */
  replaced?: string;
}

export interface ResolvedTemplate {
  roleId: string;
  /** Templates applied, most general first. */
  chain: string[];
  entitlements: ResolvedEntitlement[];
}

export class TemplateError extends Error {
  constructor(
    message: string,
    readonly path: string[] = [],
  ) {
    super(message);
    this.name = 'TemplateError';
  }
}

/**
 * Orders a template and its ancestors so every parent comes before its children (depth first, in
 * the order parents are listed). Diamond inheritance applies the shared ancestor once. Throws on a
 * cycle or an unknown parent.
 */
export function linearize(roleId: string, templates: readonly RoleTemplate[]): string[] {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const order: string[] = [];
  const done = new Set<string>();
  const stack: string[] = [];

  const visit = (id: string): void => {
    if (done.has(id)) return;
    const at = stack.indexOf(id);
    if (at >= 0) {
      const cycle = [...stack.slice(at), id];
      throw new TemplateError(`Template inheritance cycle: ${cycle.join(' > ')}`, cycle);
    }
    const t = byId.get(id);
    if (!t) {
      const from = stack[stack.length - 1];
      throw new TemplateError(
        from ? `Template "${from}" extends unknown template "${id}"` : `Unknown role template "${id}"`,
        [...stack, id],
      );
    }
    stack.push(id);
    for (const parent of t.extends) visit(parent);
    stack.pop();
    done.add(id);
    order.push(id);
  };

  visit(roleId);
  return order;
}

/**
 * Resolves the full access a role gets at a site.
 * Rules, applied from the most general template to the most specific:
 * 1. `group.site.*` becomes the person's site distribution group.
 * 2. A grant replaces any earlier entitlement of the same system (one level per system).
 * 3. `excludes` removes inherited entitlements, by id or by system name.
 * 4. The same id granted twice is kept once, credited to the most specific template.
 */
export function resolveTemplate(
  roleId: string,
  site: SiteId,
  templates: readonly RoleTemplate[],
  catalog: Catalog,
): ResolvedTemplate {
  const chain = linearize(roleId, templates);
  const byId = new Map(templates.map((t) => [t.id, t]));
  const held = new Map<string, ResolvedEntitlement>();

  for (const tid of chain) {
    const t = byId.get(tid);
    if (!t) continue;
    for (const raw of t.grants) {
      const id = raw === SITE_GROUP ? `group.site.${site}` : raw;
      if (!catalog.has(id)) throw new TemplateError(`Template "${tid}" grants unknown entitlement "${id}"`);
      const ent = entitlement(catalog, id);
      let replaced: string | undefined;
      if (ent.system) {
        for (const [otherId, other] of held) {
          if (otherId !== id && other.entitlement.system === ent.system) {
            held.delete(otherId);
            replaced = otherId;
          }
        }
      }
      held.delete(id);
      held.set(id, { entitlement: ent, source: tid, ...(replaced ? { replaced } : {}) });
    }
    for (const ex of t.excludes) {
      for (const [id, r] of held) {
        if (id === ex || r.entitlement.system === ex) held.delete(id);
      }
    }
  }

  return { roleId, chain, entitlements: [...held.values()] };
}

/** Ids only, for comparisons. */
export function resolvedIds(
  roleId: string,
  site: SiteId,
  templates: readonly RoleTemplate[],
  catalog: Catalog,
) {
  return resolveTemplate(roleId, site, templates, catalog).entitlements.map((r) => r.entitlement.id);
}

/** Checks every template once; returns readable problems instead of throwing. */
export function validateTemplates(templates: readonly RoleTemplate[], catalog: Catalog): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const t of templates) {
    if (ids.has(t.id)) problems.push(`Duplicate template id "${t.id}"`);
    ids.add(t.id);
  }
  for (const t of templates) {
    try {
      resolveTemplate(t.id, 'asheville', templates, catalog);
    } catch (err) {
      problems.push(err instanceof Error ? err.message : String(err));
    }
  }
  return [...new Set(problems)];
}
