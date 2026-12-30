import { CATALOG, ROLE_TEMPLATES } from './catalog';
import type { Ctx } from './cases';
import { resolvedIds } from './templates';
import type { Person, SiteId } from './types';

/** Test helpers. */
export const ctx: Ctx = { catalog: CATALOG, templates: ROLE_TEMPLATES };

export function person(roleId: string, site: SiteId = 'durham', extra: Partial<Person> = {}): Person {
  return {
    id: 'p-test',
    name: 'Imani Okonkwo',
    email: 'imani.okonkwo@cedarlinehealth.example',
    roleId,
    site,
    managerId: null,
    status: 'active',
    startDate: '2023-03-06',
    grants: resolvedIds(roleId, site, ROLE_TEMPLATES, CATALOG),
    ...extra,
  };
}

export const T = (date: string, hhmm: string) => `${date}T${hhmm}:00.000Z`;
