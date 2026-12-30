import { MagnifyingGlass } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { roleName, SITES, siteName } from '../domain/catalog';
import { useStore } from '../state/store';
import { Empty, LineMark } from '../components/ui';

const STATUS: Record<string, string> = { active: 'Active', 'pre-start': 'Starting soon', departed: 'Left' };

export default function People() {
  const store = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const site = params.get('site') ?? '';
  const status = params.get('status') ?? '';
  const openCase = useMemo(() => {
    const m = new Map<string, (typeof store.cases)[number]>();
    for (const c of store.cases) if (!c.closedAt) m.set(c.personId, c);
    return m;
  }, [store]);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const list = store.people
    .filter((p) => (!site || p.site === site) && (!status || p.status === status))
    .filter((p) => !q || `${p.name} ${roleName(p.roleId)} ${p.email}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>People</h1>
          <p className="lede">
            {store.people.filter((p) => p.status === 'active').length} active staff. Open a person to see what
            they hold today and their full audit trail.
          </p>
        </div>
      </header>
      <div className="filters" role="search">
        <label className="field-search">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <span className="sr-only">Search people</span>
          <input
            type="search"
            placeholder="Name, role or email"
            value={q}
            onChange={(e) => set('q', e.target.value)}
          />
        </label>
        <label className="field-inline">
          <span>Site</span>
          <select value={site} onChange={(e) => set('site', e.target.value)}>
            <option value="">All sites</option>
            {SITES.map((s) => (
              <option key={s.id} value={s.id}>
                {siteName(s.id)}
              </option>
            ))}
          </select>
        </label>
        <label className="field-inline">
          <span>Status</span>
          <select value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">Everyone</option>
            <option value="active">Active</option>
            <option value="pre-start">Starting soon</option>
            <option value="departed">Left</option>
          </select>
        </label>
      </div>
      {list.length === 0 ? (
        <Empty title="Nobody matches">
          <button type="button" className="btn btn-sm" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        </Empty>
      ) : (
        <div className="table-wrap">
          <table className="board">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Site</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Access items
                </th>
                <th scope="col">Open case</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const c = openCase.get(p.id);
                return (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/people/${p.id}`} className="case-link">
                        {p.name}
                      </Link>
                      <span className="cell-sub">{p.email}</span>
                    </td>
                    <td>{roleName(p.roleId)}</td>
                    <td>{siteName(p.site)}</td>
                    <td>
                      <span className={`pstatus pstatus-${p.status}`}>{STATUS[p.status]}</span>
                    </td>
                    <td className="num">{p.grants.length}</td>
                    <td>
                      {c ? (
                        <Link to={`/cases/${c.id}`} className="case-link">
                          <LineMark type={c.type} /> {c.id}
                        </Link>
                      ) : (
                        <span className="cell-sub">None</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
