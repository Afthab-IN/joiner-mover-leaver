import { DownloadSimple } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router-dom';
import { eventsFor } from '../domain/audit';
import { CATALOG, entitlement, entitlementLabel, roleName, siteName } from '../domain/catalog';
import { auditCsv } from '../domain/export';
import type { EntitlementKind } from '../domain/types';
import { LINE_LABEL } from '../domain/workflows';
import { downloadText } from '../lib/download';
import { fmtDateTime, fmtDay } from '../lib/format';
import { useStore } from '../state/store';
import { Empty, LineMark } from '../components/ui';

const KINDS: EntitlementKind[] = ['licence', 'app', 'group', 'hardware', 'training'];

export default function PersonDetail() {
  const { id = '' } = useParams();
  const store = useStore();
  const p = store.personById.get(id);
  if (!p) {
    return (
      <div className="page">
        <Empty title="Person not found">
          <Link to="/people" className="btn btn-sm">
            Back to people
          </Link>
        </Empty>
      </div>
    );
  }
  const manager = p.managerId ? store.personById.get(p.managerId) : undefined;
  const cases = store.cases.filter((c) => c.personId === p.id);
  const events = eventsFor(store.audit, { personId: p.id });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="case-id">
            <Link to="/people">People</Link> / {p.id}
          </p>
          <h1>{p.name}</h1>
          <p className="lede">
            {roleName(p.roleId)}, {siteName(p.site)}. {p.email}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          disabled={events.length === 0}
          onClick={() => downloadText(`${p.id}-audit.csv`, auditCsv(events))}
        >
          <DownloadSimple size={15} weight="bold" aria-hidden="true" />
          Audit CSV
        </button>
      </header>

      <dl className="case-facts person-facts">
        <div>
          <dt>Status</dt>
          <dd>{p.status === 'pre-start' ? 'Starting soon' : p.status === 'departed' ? 'Left' : 'Active'}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{fmtDay(p.startDate)}</dd>
        </div>
        {p.endDate && (
          <div>
            <dt>Last day</dt>
            <dd>{fmtDay(p.endDate)}</dd>
          </div>
        )}
        <div>
          <dt>Manager</dt>
          <dd>{manager ? <Link to={`/people/${manager.id}`}>{manager.name}</Link> : 'None'}</dd>
        </div>
        <div>
          <dt>Device</dt>
          <dd>{p.deviceTag ?? 'None'}</dd>
        </div>
      </dl>

      <div className="person-grid">
        <section className="section" aria-labelledby="holds-title">
          <h2 id="holds-title">Holds today ({p.grants.length})</h2>
          {p.grants.length === 0 ? (
            <p className="hint">No access assigned.</p>
          ) : (
            <ul className="items items-plain">
              {KINDS.flatMap((k) =>
                p.grants
                  .filter((g) => entitlement(CATALOG, g).kind === k)
                  .map((g) => {
                    const ent = entitlement(CATALOG, g);
                    return (
                      <li key={g} className="item">
                        <span className={`kind kind-${ent.kind}`}>{ent.kind}</span>
                        <span className="item-main">
                          <span className="item-name">{entitlementLabel(ent)}</span>
                        </span>
                        {ent.sensitivity !== 'standard' && (
                          <span className={`sens sens-${ent.sensitivity}`}>{ent.sensitivity}</span>
                        )}
                      </li>
                    );
                  }),
              )}
            </ul>
          )}
        </section>
        <div>
          <section className="section" aria-labelledby="cases-title">
            <h2 id="cases-title">Cases</h2>
            {cases.length === 0 ? (
              <p className="hint">No joiner, mover or leaver cases.</p>
            ) : (
              <ul className="plain-list">
                {cases.map((c) => (
                  <li key={c.id}>
                    <LineMark type={c.type} />{' '}
                    <Link to={`/cases/${c.id}`} className="case-link">
                      {c.id}
                    </Link>{' '}
                    {LINE_LABEL[c.type]} case, effective {fmtDay(c.effectiveDate)}
                    {c.closedAt ? ', closed' : ', open'}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="section" aria-labelledby="paudit-title">
            <h2 id="paudit-title">Audit trail</h2>
            {events.length === 0 ? (
              <p className="hint">Nothing recorded for this person yet.</p>
            ) : (
              <ol className="audit">
                {[...events].reverse().map((e) => (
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
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
