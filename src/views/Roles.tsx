import { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  CATALOG,
  entitlementLabel,
  JOB_ROLES,
  ROLE_TEMPLATES,
  roleName,
  SITES,
  siteName,
} from '../domain/catalog';
import { diffAccess, type DiffItem } from '../domain/diff';
import { resolvedIds, resolveTemplate } from '../domain/templates';
import type { EntitlementKind, SiteId } from '../domain/types';
import { useStore } from '../state/store';

const KINDS: { kind: EntitlementKind; label: string }[] = [
  { kind: 'licence', label: 'Licences' },
  { kind: 'app', label: 'Applications' },
  { kind: 'group', label: 'Groups' },
  { kind: 'hardware', label: 'Hardware' },
  { kind: 'training', label: 'Training' },
];

function DiffList({ title, items, cls }: { title: string; items: DiffItem[]; cls: string }) {
  return (
    <div className={`diff-col ${cls}`}>
      <h3>
        {title} <span className="count">{items.length}</span>
      </h3>
      <ul className="items items-plain">
        {items.map((d) => (
          <li key={d.entitlement.id} className="item">
            <span className={`kind kind-${d.entitlement.kind}`}>{d.entitlement.kind}</span>
            <span className="item-main">
              <span className="item-name">{entitlementLabel(d.entitlement)}</span>
              <span className="item-sub">
                {d.requiresApproval && <span>Approval: {d.approver ?? 'data owner'}</span>}
                {d.levelChange && <span>Level change</span>}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Roles() {
  const { id = JOB_ROLES[0]?.id ?? '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const store = useStore();
  const site = (params.get('site') ?? 'asheville') as SiteId;
  const compare = params.get('compare') ?? '';
  const role = ROLE_TEMPLATES.find((r) => r.id === id && !r.abstract);

  const resolved = useMemo(
    () => (role ? resolveTemplate(role.id, site, ROLE_TEMPLATES, CATALOG) : null),
    [role, site],
  );
  const holders = store.people.filter((p) => p.roleId === id && p.status === 'active').length;
  const diff = useMemo(() => {
    if (!role || !compare) return null;
    const from = resolvedIds(role.id, site, ROLE_TEMPLATES, CATALOG);
    const to = resolvedIds(compare, site, ROLE_TEMPLATES, CATALOG);
    return diffAccess(from, to, from, CATALOG);
  }, [role, compare, site]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Role templates</h1>
          <p className="lede">
            What each job gets on day one. Templates inherit from building blocks, and a more specific
            template replaces an inherited access level instead of adding a second one.
          </p>
        </div>
      </header>

      <div className="roles-layout">
        <nav className="role-list" aria-label="Job roles">
          {JOB_ROLES.map((r) => (
            <Link
              key={r.id}
              to={`/roles/${r.id}${params.toString() ? `?${params.toString()}` : ''}`}
              className={`role-link ${r.id === id ? 'active' : ''}`}
              aria-current={r.id === id ? 'page' : undefined}
            >
              <span className="role-short">{r.short}</span>
              <span>{r.name}</span>
            </Link>
          ))}
        </nav>

        {!role || !resolved ? (
          <div className="panel">
            <p>No job role called {id}.</p>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/roles')}>
              Show the first role
            </button>
          </div>
        ) : (
          <div className="role-body">
            <div className="role-head">
              <div>
                <h2>{role.name}</h2>
                <p className="hint">
                  {role.department} department. {holders} active{' '}
                  {holders === 1 ? 'person holds' : 'people hold'} this role.
                </p>
              </div>
              <label className="field-inline">
                <span>Site</span>
                <select value={site} onChange={(e) => setParam('site', e.target.value)}>
                  {SITES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {siteName(s.id)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <ol className="chain-line" aria-label="Inheritance, most general first">
              {resolved.chain.map((t) => (
                <li key={t}>
                  <span className="chain-dot" aria-hidden="true" />
                  <span>{ROLE_TEMPLATES.find((x) => x.id === t)?.name ?? t}</span>
                </li>
              ))}
            </ol>

            <div className="ent-groups">
              {KINDS.map(({ kind, label }) => {
                const list = resolved.entitlements.filter((e) => e.entitlement.kind === kind);
                if (!list.length) return null;
                return (
                  <section key={kind} className="ent-group" aria-label={label}>
                    <h3>
                      {label} <span className="count">{list.length}</span>
                    </h3>
                    <ul>
                      {list.map((e) => (
                        <li key={e.entitlement.id}>
                          <span className="ent-name">{entitlementLabel(e.entitlement)}</span>
                          <span className="ent-tags">
                            {e.entitlement.sensitivity !== 'standard' && (
                              <span className={`sens sens-${e.entitlement.sensitivity}`}>
                                {e.entitlement.sensitivity}
                              </span>
                            )}
                            <span className="src">
                              from {ROLE_TEMPLATES.find((t) => t.id === e.source)?.name ?? e.source}
                            </span>
                            {e.replaced && (
                              <span className="src">
                                replaces{' '}
                                {entitlementLabel(CATALOG.get(e.replaced) ?? e.entitlement).split(': ')[1] ??
                                  e.replaced}
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>

            <section className="section compare" aria-labelledby="compare-title">
              <div className="section-head">
                <h2 id="compare-title">Preview a role change</h2>
                <label className="field-inline">
                  <span>Move to</span>
                  <select value={compare} onChange={(e) => setParam('compare', e.target.value)}>
                    <option value="">Choose a role</option>
                    {JOB_ROLES.filter((r) => r.id !== role.id).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {diff ? (
                <>
                  <p className="hint">
                    A {role.name.toLowerCase()} moving to {roleName(compare).toLowerCase()} at the same site.
                    This is the diff a mover case starts from.
                  </p>
                  <div className="diff diff-mover">
                    <DiffList title="Add" items={diff.add} cls="diff-add" />
                    <DiffList title="Remove" items={diff.remove} cls="diff-remove" />
                    <DiffList title="Keep" items={diff.keep} cls="diff-keep" />
                  </div>
                </>
              ) : (
                <p className="hint">Pick a role to see what would be added, removed and kept.</p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
