import { DownloadSimple, Printer, ShieldCheck, ShieldWarning } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { eventsFor, verifyChain } from '../domain/audit';
import {
  advanceMigration,
  clearBlocker,
  completeAction,
  completeStep,
  decideApproval,
  failMigration,
  raiseBlocker,
  startStep,
  toggleChecklist,
  viewCase,
  type StepView,
} from '../domain/cases';
import { CATALOG, entitlement, entitlementLabel, roleName, siteName } from '../domain/catalog';
import { downstream } from '../domain/dag';
import { auditCsv, caseExport } from '../domain/export';
import { CTX } from '../domain/seed';
import { MIGRATION_STAGES, type Case, type CaseAction, type MigrationStageId } from '../domain/types';
import { LINE_LABEL, WORKFLOWS } from '../domain/workflows';
import { downloadText } from '../lib/download';
import { fmtDateTime, fmtDay } from '../lib/format';
import { useStore } from '../state/store';
import { MetroMap } from '../components/MetroMap';
import { Empty, OwnerChip, LinePlate, SlaChip } from '../components/ui';

const STATUS_LABEL: Record<StepView['status'], string> = {
  done: 'Done',
  skipped: 'Not needed',
  locked: 'Waiting on earlier steps',
  ready: 'Ready to start',
  'in-progress': 'In progress',
  blocked: 'Blocked',
};

const ACTION_LABEL: Record<CaseAction['status'], string> = {
  'awaiting-approval': 'Awaiting approval',
  pending: 'To do',
  done: 'Done',
  denied: 'Denied',
};

function useCaseRunner(c: Case) {
  const store = useStore();
  const [error, setError] = useState<string | null>(null);
  const run = (op: Parameters<typeof store.run>[1], success?: string) => {
    const err = store.run(c.id, op);
    setError(err);
    if (!err && success) store.toast(success);
    return !err;
  };
  return { run, error, setError };
}

function ActionRow({
  a,
  view,
  approvals,
  run,
}: {
  a: CaseAction;
  view: ReturnType<typeof viewCase>;
  approvals: boolean;
  run: ReturnType<typeof useCaseRunner>['run'];
}) {
  const ent = entitlement(CATALOG, a.entitlementId);
  const step = view.steps.find((s) => s.def.id === a.stepId);
  const approvalStep = view.steps.find((s) => s.def.approvals);
  const canDecide =
    a.status === 'awaiting-approval' && approvalStep && !['locked', 'done'].includes(approvalStep.status);
  const canDo =
    !approvals && a.status === 'pending' && step && ['ready', 'in-progress'].includes(step.status);
  const label = entitlementLabel(ent);
  return (
    <li className={`item item-${a.status}`}>
      <span className={`kind kind-${ent.kind}`}>{ent.kind}</span>
      <span className="item-main">
        <span className="item-name">
          {a.op === 'revoke' && !approvals ? <span className="op">Remove</span> : null}
          {label}
        </span>
        <span className="item-sub">
          {ent.sensitivity !== 'standard' && (
            <span className={`sens sens-${ent.sensitivity}`}>{ent.sensitivity}</span>
          )}
          {ent.approver && a.op === 'grant' && <span>Approver: {ent.approver}</span>}
          {a.adHoc && <span className="adhoc">Granted by hand, not in old role</span>}
          {a.doneAt && (
            <span>
              {a.op === 'grant' ? 'Granted' : 'Removed'} {fmtDateTime(a.doneAt)} by {a.doneBy}
            </span>
          )}
          {a.decidedAt && approvals && (
            <span>
              {a.status === 'denied' ? 'Denied' : 'Approved'} by {a.decidedBy}
            </span>
          )}
        </span>
      </span>
      <span className={`state state-${a.status}`}>{ACTION_LABEL[a.status]}</span>
      {canDecide && (
        <span className="item-btns">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              run((cc, actor, now) => decideApproval(cc, a.id, true, actor, now, CTX), `Approved: ${label}`)
            }
          >
            Approve
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() =>
              run((cc, actor, now) => decideApproval(cc, a.id, false, actor, now, CTX), `Denied: ${label}`)
            }
          >
            Deny
          </button>
        </span>
      )}
      {canDo && (
        <span className="item-btns">
          <button
            type="button"
            className="btn btn-sm"
            aria-label={`${a.op === 'grant' ? 'Grant' : 'Remove'} ${label}`}
            onClick={() => run((cc, actor, now) => completeAction(cc, a.id, actor, now, CTX))}
          >
            {a.op === 'grant' ? 'Grant' : 'Remove'}
          </button>
        </span>
      )}
    </li>
  );
}

function StationPanel({ c, s, view }: { c: Case; s: StepView; view: ReturnType<typeof viewCase> }) {
  const { run, error } = useCaseRunner(c);
  const [blocker, setBlocker] = useState('');
  const wf = WORKFLOWS[c.type];
  const holds = downstream(wf.steps, s.def.id).map((id) => wf.steps.find((x) => x.id === id)?.title ?? id);
  const open = ['ready', 'in-progress', 'blocked'].includes(s.status);
  const items = s.def.approvals
    ? c.actions.filter((a) => a.status === 'awaiting-approval' || a.decidedAt)
    : c.actions.filter((a) => a.stepId === s.def.id);

  return (
    <section className="station-panel" aria-labelledby="station-title" data-testid="station-panel">
      <p className="sp-kicker">
        Station {view.steps.indexOf(s) + 1} of {view.total}
      </p>
      <h2 id="station-title">{s.def.title}</h2>
      <div className="sp-meta">
        <OwnerChip owner={s.def.owner} />
        <span className={`st-word st-word-${s.status}`}>{STATUS_LABEL[s.status]}</span>
        <SlaChip sla={s.sla} />
      </div>
      <dl className="sp-facts">
        <div>
          <dt>Due</dt>
          <dd>{s.status === 'skipped' ? 'Not needed' : fmtDateTime(s.sla.due)}</dd>
        </div>
        {s.state.completedAt && (
          <div>
            <dt>Finished</dt>
            <dd>
              {fmtDateTime(s.state.completedAt)} by {s.state.completedBy}
            </dd>
          </div>
        )}
        {s.def.dependsOn.length > 0 && (
          <div>
            <dt>Needs</dt>
            <dd>
              {s.def.dependsOn.map((d) => {
                const dep = view.steps.find((x) => x.def.id === d);
                return (
                  <span key={d} className={`dep dep-${dep?.status}`}>
                    {dep?.def.title}
                  </span>
                );
              })}
            </dd>
          </div>
        )}
        {holds.length > 0 && (
          <div>
            <dt>Holds up</dt>
            <dd>{holds.join(', ')}</dd>
          </div>
        )}
      </dl>
      <p className="sp-desc">{s.state.skipReason ?? s.def.description}</p>

      {s.state.blocker && (
        <div className="blocker" role="note">
          <strong>Blocked:</strong> {s.state.blocker.reason}
          <span className="blocker-by">
            Raised by {s.state.blocker.raisedBy}, {fmtDateTime(s.state.blocker.raisedAt)}
          </span>
          {!c.closedAt && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                run((cc, actor, now) => clearBlocker(cc, s.def.id, actor, now), 'Blocker cleared')
              }
            >
              Clear blocker
            </button>
          )}
        </div>
      )}

      {s.def.checklist && s.def.checklist.length > 0 && (
        <fieldset className="checklist" disabled={!open || !!s.state.blocker}>
          <legend>Checklist</legend>
          {s.def.checklist.map((item, i) => (
            <label key={item}>
              <input
                type="checkbox"
                checked={!!s.state.checked[i]}
                onChange={() => run((cc, actor, now) => toggleChecklist(cc, s.def.id, i, actor, now))}
              />
              {item}
            </label>
          ))}
        </fieldset>
      )}

      {items.length > 0 && (
        <div className="sp-items">
          <h3>{s.def.approvals ? 'Approval decisions' : 'Access items at this station'}</h3>
          <ul className="items">
            {items.map((a) => (
              <ActionRow key={a.id} a={a} view={view} approvals={!!s.def.approvals} run={run} />
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {open && !c.closedAt && (
        <div className="sp-actions">
          {s.state.status === 'todo' && s.status !== 'blocked' && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                run((cc, actor, now) => startStep(cc, s.def.id, actor, now), `Started: ${s.def.title}`)
              }
            >
              Start
            </button>
          )}
          <button
            type="button"
            className="btn btn-ink"
            onClick={() =>
              run((cc, actor, now) => completeStep(cc, s.def.id, actor, now, CTX), `Done: ${s.def.title}`)
            }
          >
            Complete station
          </button>
        </div>
      )}
      {(open || s.status === 'locked') && !s.state.blocker && !c.closedAt && (
        <form
          className="raise"
          onSubmit={(e) => {
            e.preventDefault();
            if (run((cc, actor, now) => raiseBlocker(cc, s.def.id, blocker, actor, now), 'Blocker raised'))
              setBlocker('');
          }}
        >
          <label htmlFor="blocker-input">Raise a blocker</label>
          <div className="raise-row">
            <input
              id="blocker-input"
              value={blocker}
              placeholder="What is stopping this step?"
              onChange={(e) => setBlocker(e.target.value)}
            />
            <button type="submit" className="btn btn-sm">
              Raise
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Migration({ c, view }: { c: Case; view: ReturnType<typeof viewCase> }) {
  const { run, error } = useCaseRunner(c);
  const [note, setNote] = useState('');
  const m = c.migration;
  if (!m) return null;
  const step = view.steps.find((s) => s.def.deviceMigration);
  const live = step && ['ready', 'in-progress', 'blocked'].includes(step.status);
  const nextIdx = m.stages.findIndex((s) => s.status !== 'done');
  const next = m.stages[nextIdx];
  const label = (id: MigrationStageId) => MIGRATION_STAGES.find((x) => x.id === id)?.label ?? id;
  return (
    <section className="section migration" aria-labelledby="mig-title">
      <h2 id="mig-title">Device migration</h2>
      <p className="hint">
        From {m.fromDevice === 'none' ? 'no assigned device' : entitlement(CATALOG, m.fromDevice).name} to{' '}
        {entitlement(CATALOG, m.toDevice).name}. Stages run in order; a failure blocks the station until it
        passes.
      </p>
      <ol className="mig-line">
        {m.stages.map((st, i) => (
          <li key={st.id} className={`mig-stop mig-${st.status} ${i === nextIdx ? 'mig-next' : ''}`}>
            <span className="mig-dot" aria-hidden="true" />
            <span className="mig-name">{label(st.id)}</span>
            <span className="mig-when">
              {st.status === 'done' && st.at
                ? fmtDateTime(st.at)
                : st.status === 'failed'
                  ? 'Failed'
                  : 'Pending'}
            </span>
            {st.note && <span className="mig-note">{st.note}</span>}
          </li>
        ))}
      </ol>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {next && !c.closedAt && (
        <div className="mig-actions">
          {!live && <p className="hint">Opens once the access diff review is done.</p>}
          {live && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  run(
                    (cc, actor, now) => advanceMigration(cc, next.id, actor, now),
                    `${label(next.id)}: done`,
                  )
                }
              >
                Mark &ldquo;{label(next.id)}&rdquo; done
              </button>
              <form
                className="raise-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    run((cc, actor, now) => failMigration(cc, next.id, note, actor, now), 'Failure recorded')
                  )
                    setNote('');
                }}
              >
                <label className="sr-only" htmlFor="mig-note">
                  What failed
                </label>
                <input
                  id="mig-note"
                  value={note}
                  placeholder="What failed?"
                  onChange={(e) => setNote(e.target.value)}
                />
                <button type="submit" className="btn btn-sm btn-ghost">
                  Record failure
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function AccessSection({ c, view }: { c: Case; view: ReturnType<typeof viewCase> }) {
  const { run, error } = useCaseRunner(c);
  const grants = c.actions.filter((a) => a.op === 'grant');
  const revokes = c.actions.filter((a) => a.op === 'revoke');
  const keep =
    c.type === 'mover' ? c.baselineGrants.filter((g) => !c.actions.some((a) => a.entitlementId === g)) : [];
  const col = (title: string, list: CaseAction[], cls: string, empty: string) => (
    <div className={`diff-col ${cls}`}>
      <h3>
        {title} <span className="count">{list.length}</span>
      </h3>
      {list.length === 0 ? (
        <p className="hint">{empty}</p>
      ) : (
        <ul className="items">
          {list.map((a) => (
            <ActionRow key={a.id} a={a} view={view} approvals={false} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <section className="section" aria-labelledby="access-title">
      <h2 id="access-title">
        {c.type === 'mover'
          ? 'Access diff: old role to new role'
          : c.type === 'joiner'
            ? 'Access to provision'
            : 'Access to revoke'}
      </h2>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className={`diff diff-${c.type}`}>
        {c.type !== 'leaver' &&
          col(c.type === 'mover' ? 'Add' : 'Grant', grants, 'diff-add', 'Nothing to add.')}
        {c.type !== 'joiner' && col('Remove', revokes, 'diff-remove', 'Nothing to remove.')}
        {c.type === 'mover' && (
          <div className="diff-col diff-keep">
            <h3>
              Keep <span className="count">{keep.length}</span>
            </h3>
            <ul className="items items-plain">
              {keep.map((id) => {
                const ent = entitlement(CATALOG, id);
                return (
                  <li key={id} className="item">
                    <span className={`kind kind-${ent.kind}`}>{ent.kind}</span>
                    <span className="item-main">
                      <span className="item-name">{entitlementLabel(ent)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

export default function CaseDetail() {
  const { id = '' } = useParams();
  const store = useStore();
  const [params, setParams] = useSearchParams();
  const c = store.caseById.get(id);
  const view = useMemo(() => (c ? viewCase(c, store.clock) : null), [c, store.clock]);
  const chain = useMemo(() => verifyChain(store.audit), [store.audit]);
  const mapRef = useRef<HTMLDivElement>(null);
  const caseId = c?.id;
  // On narrow screens the map scrolls sideways: bring the selected station into view on open.
  useEffect(() => {
    const box = mapRef.current;
    const station = box?.querySelector('.st-selected');
    if (!box || !station || box.scrollWidth <= box.clientWidth) return;
    const b = box.getBoundingClientRect();
    const r = station.getBoundingClientRect();
    box.scrollLeft += r.left + r.width / 2 - (b.left + b.width / 2);
  }, [caseId]);

  if (!c || !view) {
    return (
      <div className="page">
        <Empty title={`No case called ${id}`}>
          <Link to="/cases" className="btn btn-sm">
            Back to cases
          </Link>
        </Empty>
      </div>
    );
  }
  const person = store.personById.get(c.personId);
  const manager = person?.managerId ? store.personById.get(person.managerId) : undefined;
  const fallback = view.breached[0] ?? view.active[0] ?? view.steps[view.steps.length - 1];
  const selectedId = params.get('step') ?? fallback?.def.id ?? null;
  const selected = view.steps.find((s) => s.def.id === selectedId) ?? fallback;
  const events = eventsFor(store.audit, { caseId: c.id }).slice().reverse();
  const select = (sid: string) => {
    const next = new URLSearchParams(params);
    next.set('step', sid);
    setParams(next, { replace: true });
  };

  const change =
    c.type === 'joiner'
      ? `Joining as ${roleName(c.toRoleId)}`
      : c.type === 'mover'
        ? `${roleName(c.fromRoleId)} to ${roleName(c.toRoleId)}`
        : `Leaving as ${roleName(c.fromRoleId)}`;

  return (
    <div className={`page case-page line-${c.type}`}>
      <header className="case-head">
        <LinePlate type={c.type} size="lg" />
        <div className="case-title">
          <p className="case-id">
            {c.id} · {LINE_LABEL[c.type]} line {c.closedAt ? '(closed)' : ''}
          </p>
          <h1>{person?.name ?? 'Unknown person'}</h1>
          <p className="case-change">{change}</p>
        </div>
        <dl className="case-facts">
          <div>
            <dt>{c.type === 'joiner' ? 'Start date' : c.type === 'mover' ? 'Effective' : 'Last day'}</dt>
            <dd>{fmtDay(c.effectiveDate)}</dd>
          </div>
          <div>
            <dt>Site</dt>
            <dd>{siteName(c.site)}</dd>
          </div>
          <div>
            <dt>Manager</dt>
            <dd>{manager?.name ?? 'Not set'}</dd>
          </div>
          {c.termination && (
            <div>
              <dt>Exit</dt>
              <dd className={c.termination === 'involuntary' ? 'warn-text' : ''}>
                {c.termination === 'involuntary' ? 'Involuntary' : 'Voluntary'}
              </dd>
            </div>
          )}
          <div>
            <dt>Progress</dt>
            <dd>
              {view.done} of {view.total} stations
            </dd>
          </div>
          <div>
            <dt>Past SLA</dt>
            <dd className={view.breached.length ? 'bad-text' : ''}>{view.breached.length}</dd>
          </div>
        </dl>
        <div className="case-exports no-print">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              downloadText(
                `${c.id}.json`,
                JSON.stringify(caseExport(c, person, store.audit, store.clock, CATALOG), null, 2),
                'application/json',
              )
            }
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Case JSON
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              downloadText(`${c.id}-audit.csv`, auditCsv(eventsFor(store.audit, { caseId: c.id })))
            }
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Audit CSV
          </button>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} weight="bold" aria-hidden="true" />
            Print report
          </button>
        </div>
      </header>
      {c.note && <p className="case-note">{c.note}</p>}

      <div className="case-grid">
        <section className="map-wrap" aria-label="Line map">
          <div className="map-scroll" ref={mapRef}>
            <MetroMap type={c.type} view={view} selected={selected?.def.id ?? null} onSelect={select} />
          </div>
          <ul className="map-key" aria-label="Map key">
            <li>
              <span className="key key-done" aria-hidden="true" /> Done
            </li>
            <li>
              <span className="key key-ready" aria-hidden="true" /> Ready or in progress
            </li>
            <li>
              <span className="key key-locked" aria-hidden="true" /> Waiting on earlier steps
            </li>
            <li>
              <span className="key key-blocked" aria-hidden="true" /> Blocked
            </li>
            <li>
              <span className="key key-late" aria-hidden="true">
                LATE
              </span>{' '}
              Past SLA
            </li>
          </ul>
        </section>
        {selected && <StationPanel key={selected.def.id} c={c} s={selected} view={view} />}
      </div>

      <AccessSection c={c} view={view} />
      <Migration c={c} view={view} />

      <section className="section" aria-labelledby="audit-title">
        <div className="section-head">
          <h2 id="audit-title">Audit trail</h2>
          <span className={`chain ${chain.ok ? 'chain-ok' : 'chain-bad'}`}>
            {chain.ok ? (
              <ShieldCheck size={16} weight="bold" aria-hidden="true" />
            ) : (
              <ShieldWarning size={16} weight="bold" aria-hidden="true" />
            )}
            {chain.ok
              ? `Hash chain verified (${chain.count} events)`
              : `Hash chain broken at event #${chain.brokenAt}: ${chain.reason}`}
          </span>
        </div>
        <ol className="audit">
          {events.map((e) => (
            <li key={e.seq}>
              <time dateTime={e.at}>{fmtDateTime(e.at)}</time>
              <span className="audit-action">{e.action}</span>
              <span className="audit-detail">{e.detail}</span>
              <span className="audit-actor">{e.actor}</span>
              <code className="audit-hash" title={e.hash}>
                #{e.seq} {e.hash.slice(0, 10)}
              </code>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
