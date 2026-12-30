import { MagnifyingGlass } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { viewCase, type CaseView } from '../domain/cases';
import { roleName, SITES, siteName } from '../domain/catalog';
import type { CaseType } from '../domain/types';
import { LINE_LABEL, WORKFLOWS } from '../domain/workflows';
import { fmtDay } from '../lib/format';
import { useStore } from '../state/store';
import { NewCase } from '../components/NewCase';
import { Empty, LineMark, SlaChip } from '../components/ui';

const TYPES: CaseType[] = ['joiner', 'mover', 'leaver'];

function Progress({ v }: { v: CaseView }) {
  return (
    <span className={`mini-line line-${v.case.type}`} aria-label={`${v.done} of ${v.total} steps done`}>
      {v.steps.map((s) => (
        <span
          key={s.def.id}
          className={`mini-stop ms-${s.status} ${s.sla.state === 'breached' ? 'ms-late' : ''}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function worst(v: CaseView) {
  if (v.closed) return null;
  const s = v.breached[0] ?? v.dueSoon[0] ?? [...v.active].sort((a, b) => a.sla.marginMs - b.sla.marginMs)[0];
  return s ?? null;
}

export default function Cases() {
  const store = useStore();
  const [params, setParams] = useSearchParams();
  const line = (params.get('line') ?? '') as CaseType | '';
  const step = params.get('step') ?? '';
  const state = params.get('state') ?? 'open';
  const site = params.get('site') ?? '';
  const q = params.get('q') ?? '';
  const showNew = params.get('new') === '1';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'line') next.delete('step');
    setParams(next, { replace: true });
  };

  const views = useMemo(() => store.cases.map((c) => viewCase(c, store.clock)), [store.cases, store.clock]);
  const filtered = views.filter((v) => {
    const c = v.case;
    if (line && c.type !== line) return false;
    if (state === 'open' && v.closed) return false;
    if (state === 'closed' && !v.closed) return false;
    if (state === 'late' && v.breached.length === 0) return false;
    if (site && c.site !== site) return false;
    if (
      step &&
      !v.steps.some((s) => s.def.id === step && ['ready', 'in-progress', 'blocked'].includes(s.status))
    ) {
      return false;
    }
    if (q) {
      const p = store.personById.get(c.personId);
      const hay = `${c.id} ${p?.name ?? ''} ${roleName(c.fromRoleId)} ${roleName(c.toRoleId)}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });
  const stepTitle = line && step ? WORKFLOWS[line].steps.find((s) => s.id === step)?.title : null;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Cases</h1>
          <p className="lede">Every joiner, mover and leaver, with the step that needs attention next.</p>
        </div>
        {!showNew && (
          <button type="button" className="btn btn-ink" onClick={() => set('new', '1')}>
            Open a new case
          </button>
        )}
      </header>

      {showNew && <NewCase onClose={() => set('new', '')} />}

      <div className="filters" role="search">
        <div className="seg" role="group" aria-label="Line">
          <button type="button" aria-pressed={!line} onClick={() => set('line', '')}>
            All lines
          </button>
          {TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={line === t}
              className={`seg-${t}`}
              onClick={() => set('line', t)}
            >
              {LINE_LABEL[t]}
            </button>
          ))}
        </div>
        <label className="field-inline">
          <span>Show</span>
          <select
            value={state}
            onChange={(e) => set('state', e.target.value === 'open' ? '' : e.target.value)}
          >
            <option value="open">Open cases</option>
            <option value="late">Past SLA</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </select>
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
        <label className="field-search">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <span className="sr-only">Search cases</span>
          <input
            type="search"
            placeholder="Name, case or role"
            value={q}
            onChange={(e) => set('q', e.target.value)}
          />
        </label>
      </div>
      {stepTitle && (
        <p className="filter-note">
          At station <strong>{stepTitle}</strong> on the {LINE_LABEL[line as CaseType].toLowerCase()} line.{' '}
          <button type="button" className="link-btn" onClick={() => set('step', '')}>
            Clear
          </button>
        </p>
      )}

      {filtered.length === 0 ? (
        <Empty title="No cases match these filters">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setParams({ state: 'all' }, { replace: true })}
          >
            Show every case
          </button>
        </Empty>
      ) : (
        <div className="table-wrap">
          <table className="board">
            <caption className="sr-only">Cases</caption>
            <thead>
              <tr>
                <th scope="col">Line</th>
                <th scope="col">Case</th>
                <th scope="col">Person</th>
                <th scope="col">Change</th>
                <th scope="col">Effective</th>
                <th scope="col">Progress</th>
                <th scope="col">Next</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => {
                const c = v.case;
                const p = store.personById.get(c.personId);
                const next = worst(v);
                const change =
                  c.type === 'joiner'
                    ? `Joins as ${roleName(c.toRoleId)}`
                    : c.type === 'mover'
                      ? `${roleName(c.fromRoleId)} to ${roleName(c.toRoleId)}`
                      : `Leaves as ${roleName(c.fromRoleId)}${c.termination === 'involuntary' ? ' (involuntary)' : ''}`;
                return (
                  <tr key={c.id} className={v.breached.length ? 'row-late' : ''}>
                    <td>
                      <LineMark type={c.type} />
                    </td>
                    <td>
                      <Link to={`/cases/${c.id}`} className="case-link">
                        {c.id}
                      </Link>
                    </td>
                    <td>
                      <span className="cell-main">{p?.name ?? 'Unknown'}</span>
                      <span className="cell-sub">{siteName(c.site)}</span>
                    </td>
                    <td className="cell-change">{change}</td>
                    <td className="num">{fmtDay(c.effectiveDate)}</td>
                    <td>
                      <Progress v={v} />
                      <span className="cell-sub">
                        {v.done}/{v.total}
                      </span>
                    </td>
                    <td>
                      {v.closed ? (
                        <span className="sla sla-met">Closed</span>
                      ) : next ? (
                        <>
                          <span className="cell-main">{next.def.title}</span>
                          <SlaChip sla={next.sla} compact />
                        </>
                      ) : null}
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
