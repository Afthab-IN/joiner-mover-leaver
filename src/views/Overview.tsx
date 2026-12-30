import { ArrowRight, X } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { viewCase } from '../domain/cases';
import { LICENCES, roleName } from '../domain/catalog';
import { topoSort } from '../domain/dag';
import { reclaimReport } from '../domain/licences';
import { leaverExposure, lineHealth, privilegeCreep } from '../domain/risk';
import { formatDuration } from '../domain/sla';
import { CTX } from '../domain/seed';
import type { CaseType } from '../domain/types';
import { LINE_LABEL, WORKFLOWS } from '../domain/workflows';
import { money } from '../lib/format';
import { useStore } from '../state/store';
import { LineMark, OwnerChip, LinePlate, Stat } from '../components/ui';

const TYPES: CaseType[] = ['joiner', 'mover', 'leaver'];
const INTRO_KEY = 'jml.intro.hidden';

function StartHere({ onHide }: { onHide: () => void }) {
  return (
    <section className="start" aria-labelledby="start-title">
      <div className="start-copy">
        <h2 id="start-title">Start here: what this tool does</h2>
        <p>
          When someone joins, changes role or leaves a clinic, IT has to give or take away the right access on
          time. Miss a leaver and a former employee can still open patient records. Miss a mover and people
          collect access they no longer need.
        </p>
        <p>
          Each case here runs along a line, like a metro map. Every station is a step with an owner (IT, HR or
          the manager), a deadline and the steps it depends on. Access lists come from role templates, so
          nothing is granted or left behind by memory.
        </p>
        <ol className="start-steps">
          <li>
            The <strong>line status</strong> board shows where deadlines are slipping.
          </li>
          <li>
            Open a case, click a station, and finish the work. Try the involuntary leaver whose access is
            still on.
          </li>
          <li>
            Use <strong>+1 hour</strong> on the demo clock to watch deadlines pass, then check the{' '}
            <Link to="/risk">risk view</Link>.
          </li>
        </ol>
      </div>
      <button type="button" className="btn btn-ghost btn-sm start-hide" onClick={onHide}>
        <X size={14} weight="bold" aria-hidden="true" />
        Got it, hide this
      </button>
    </section>
  );
}

export default function Overview() {
  const store = useStore();
  const [introHidden, setIntroHidden] = useState(() => {
    try {
      return localStorage.getItem(INTRO_KEY) === '1';
    } catch {
      return false;
    }
  });
  const hideIntro = (hidden: boolean) => {
    setIntroHidden(hidden);
    try {
      localStorage.setItem(INTRO_KEY, hidden ? '1' : '0');
    } catch {
      // Storage blocked; the choice lasts for this visit.
    }
  };

  const { cases, clock, people } = store;
  const open = cases.filter((c) => !c.closedAt);
  const views = useMemo(() => open.map((c) => viewCase(c, clock)), [open, clock]);
  const health = TYPES.map((t) => ({ type: t, ...lineHealth(cases, t, clock) }));
  const exposure = leaverExposure(cases, clock, CTX.catalog);
  const creep = privilegeCreep(cases, clock, CTX.catalog).filter((c) => c.overdue);
  const reclaim = useMemo(
    () => reclaimReport(LICENCES, people, cases, CTX.catalog, clock),
    [people, cases, clock],
  );
  const breached = views
    .flatMap((v) => v.breached.map((s) => ({ v, s })))
    .sort((a, b) => a.s.sla.marginMs - b.s.sla.marginMs);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Network status</h1>
          <p className="lede">
            {open.length} open cases across the joiner, mover and leaver lines at Cedarline Health.
          </p>
        </div>
        {introHidden && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => hideIntro(false)}>
            What is this?
          </button>
        )}
      </header>

      {!introHidden && <StartHere onHide={() => hideIntro(true)} />}

      <div className="overview-grid">
        <section className="status-board" aria-labelledby="status-title">
          <h2 id="status-title" className="board-title">
            Line status
          </h2>
          <ul>
            {health.map((h) => (
              <li key={h.type}>
                <Link to={`/cases?line=${h.type}`} className={`status-row status-${h.status}`}>
                  <span className={`status-line line-${h.type}`}>{LINE_LABEL[h.type]}</span>
                  <span className="status-text">
                    <strong>{h.message}</strong>
                    <span>{h.open} open</span>
                  </span>
                  <ArrowRight size={18} weight="bold" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="stats" aria-label="Key numbers">
          <Stat
            label="Steps past SLA"
            value={breached.length}
            tone={breached.length ? 'bad' : 'good'}
            sub={breached.length ? 'Listed below, oldest first' : 'Every open step is on time'}
          />
          <Stat
            label="Leavers with access still open"
            value={exposure.length}
            tone={exposure.length ? 'bad' : 'good'}
            sub={<Link to="/risk">See the risk view</Link>}
          />
          <Stat
            label="Movers past the removal deadline"
            value={creep.length}
            tone={creep.length ? 'warn' : 'good'}
            sub="Old access not yet removed"
          />
          <Stat
            label="Licence value reclaimed, 90 days"
            value={money(reclaim.totals.reclaimedAnnual)}
            sub={`${reclaim.totals.reclaimed} seats back in the pool, per year`}
          />
        </section>
      </div>

      <section className="strip-maps" aria-labelledby="lines-title">
        <h2 id="lines-title">Where cases are on each line</h2>
        <p className="hint">
          Each station shows how many open cases are working on that step. Select one to see them.
        </p>
        {TYPES.map((t) => {
          const wf = WORKFLOWS[t];
          const order = topoSort(wf.steps);
          const typeViews = views.filter((v) => v.case.type === t);
          return (
            <div key={t} className={`strip line-${t}`}>
              <div className="strip-head">
                <LinePlate type={t} size="sm" />
                <span className="strip-count">{typeViews.length} open</span>
              </div>
              <ol className="strip-line">
                {order.map((id) => {
                  const def = wf.steps.find((s) => s.id === id);
                  if (!def) return null;
                  const here = typeViews.filter((v) =>
                    v.steps.some(
                      (s) => s.def.id === id && ['ready', 'in-progress', 'blocked'].includes(s.status),
                    ),
                  );
                  const late = here.filter((v) =>
                    v.steps.some((s) => s.def.id === id && s.sla.state === 'breached'),
                  );
                  return (
                    <li
                      key={id}
                      className={`strip-stop ${here.length ? 'has-cases' : ''} ${late.length ? 'has-late' : ''}`}
                    >
                      <Link
                        to={`/cases?line=${t}&step=${id}`}
                        aria-label={`${def.title}: ${here.length} open case${here.length === 1 ? '' : 's'}${
                          late.length ? `, ${late.length} past SLA` : ''
                        }`}
                      >
                        <span className="strip-dot" aria-hidden="true">
                          {here.length || ''}
                        </span>
                        <span className="strip-name">{def.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </section>

      <section className="attention" aria-labelledby="attention-title">
        <h2 id="attention-title">Past SLA now</h2>
        {breached.length === 0 ? (
          <p className="good-note">Nothing is late. Move the demo clock forward to see deadlines pass.</p>
        ) : (
          <ul className="late-list">
            {breached.map(({ v, s }) => {
              const p = store.personById.get(v.case.personId);
              return (
                <li key={`${v.case.id}-${s.def.id}`}>
                  <Link to={`/cases/${v.case.id}?step=${s.def.id}`} className="late-row">
                    <LineMark type={v.case.type} />
                    <span className="late-main">
                      <strong>{s.def.title}</strong>
                      <span>
                        {v.case.id}, {p?.name ?? 'Unknown'},{' '}
                        {roleName(
                          v.case.type === 'joiner' ? v.case.toRoleId : (v.case.fromRoleId ?? p?.roleId),
                        )}
                      </span>
                    </span>
                    <OwnerChip owner={s.def.owner} />
                    <span className="late-by">{formatDuration(s.sla.marginMs)} late</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
