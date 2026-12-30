import { DownloadSimple } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CATALOG, entitlement, entitlementLabel, LICENCES, roleName } from '../domain/catalog';
import { exposureCsv, licenceCsv } from '../domain/export';
import { reclaimReport } from '../domain/licences';
import { leaverExposure, privilegeCreep, type Exposure } from '../domain/risk';
import { formatDuration } from '../domain/sla';
import { downloadText } from '../lib/download';
import { fmtDateTime, fmtDayYear, money, money2 } from '../lib/format';
import { useStore } from '../state/store';
import { Empty, LineMark, Stat } from '../components/ui';

function ExposureTable({
  list,
  kind,
}: {
  list: (Exposure & { overdue?: boolean })[];
  kind: 'leaver' | 'mover';
}) {
  const store = useStore();
  return (
    <div className="table-wrap">
      <table className="board">
        <thead>
          <tr>
            <th scope="col">Case</th>
            <th scope="col">Person</th>
            <th scope="col">Severity</th>
            <th scope="col">{kind === 'leaver' ? 'Overdue since' : 'Removal due'}</th>
            <th scope="col">Still open</th>
          </tr>
        </thead>
        <tbody>
          {list.map((e) => {
            const p = store.personById.get(e.case.personId);
            const late = kind === 'leaver' || e.overdue;
            return (
              <tr key={e.case.id} className={late ? 'row-late' : ''}>
                <td>
                  <LineMark type={e.case.type} />{' '}
                  <Link
                    className="case-link"
                    to={`/cases/${e.case.id}?step=${kind === 'leaver' ? (e.breachedSteps.some((s) => s.def.id === 'access-cut') ? 'access-cut' : 'revoke-apps') : 'remove'}`}
                  >
                    {e.case.id}
                  </Link>
                </td>
                <td>
                  <span className="cell-main">{p?.name ?? 'Unknown'}</span>
                  <span className="cell-sub">
                    {kind === 'leaver'
                      ? `${roleName(e.case.fromRoleId)}${e.case.termination === 'involuntary' ? ', involuntary' : ''}`
                      : `${roleName(e.case.fromRoleId)} to ${roleName(e.case.toRoleId)}`}
                  </span>
                </td>
                <td>
                  <span className={`sev sev-${late ? e.severity : 'upcoming'}`}>
                    {late ? e.severity : 'within SLA'}
                  </span>
                </td>
                <td className="num">
                  <span className="cell-main">{fmtDateTime(e.dueAt)}</span>
                  <span className="cell-sub">
                    {late ? `${formatDuration(e.hoursOverdue * 3_600_000)} ago` : 'not yet due'}
                  </span>
                </td>
                <td>
                  <span className="cell-main">
                    {e.open.length} item{e.open.length === 1 ? '' : 's'}
                    {e.restricted ? `, ${e.restricted} restricted` : ''}
                  </span>
                  <span className="cell-sub open-items">
                    {e.open
                      .slice(0, 3)
                      .map((a) => entitlementLabel(entitlement(CATALOG, a.entitlementId)))
                      .join('; ')}
                    {e.open.length > 3 ? `; and ${e.open.length - 3} more` : ''}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Risk() {
  const store = useStore();
  const { cases, people, clock } = store;
  const leavers = useMemo(() => leaverExposure(cases, clock, CATALOG), [cases, clock]);
  const creep = useMemo(() => privilegeCreep(cases, clock, CATALOG), [cases, clock]);
  const report = useMemo(
    () => reclaimReport(LICENCES, people, cases, CATALOG, clock),
    [people, cases, clock],
  );
  const overdueCreep = creep.filter((c) => c.overdue);
  const stamp = clock.slice(0, 10);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Risk view</h1>
          <p className="lede">
            Access that should already be gone, and the licence money tied up in it. Measured at{' '}
            {fmtDateTime(clock)} on the demo clock.
          </p>
        </div>
      </header>

      <section className="stats stats-wide" aria-label="Risk summary">
        <Stat
          label="Leavers with access open past SLA"
          value={leavers.length}
          tone={leavers.length ? 'bad' : 'good'}
        />
        <Stat
          label="Movers past the removal deadline"
          value={overdueCreep.length}
          tone={overdueCreep.length ? 'warn' : 'good'}
          sub={`${creep.length - overdueCreep.length} more still within SLA`}
        />
        <Stat
          label="Seats still on people who left"
          value={report.totals.leakSeats}
          tone={report.totals.leakSeats ? 'warn' : 'good'}
          sub={`${money2(report.totals.leakCost)} paid for nothing so far`}
        />
        <Stat
          label="Reclaimed in 90 days"
          value={money(report.totals.reclaimedAnnual)}
          sub={`${report.totals.reclaimed} seats, valued per year`}
        />
      </section>

      <section className="section" aria-labelledby="leaver-risk">
        <div className="section-head">
          <h2 id="leaver-risk">Leavers with access still open past SLA</h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={leavers.length === 0}
            onClick={() =>
              downloadText(
                `leaver-exposure-${stamp}.csv`,
                exposureCsv('leaver', leavers, store.personById, CATALOG),
              )
            }
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            CSV
          </button>
        </div>
        <p className="hint">
          Critical: sign-in still enabled after the access-cut deadline. High: sign-in is off but restricted
          apps (EHR, claims, HR admin) are still assigned. Restricted items are listed first.
        </p>
        {leavers.length === 0 ? (
          <Empty title="No leaver has access open past SLA" />
        ) : (
          <ExposureTable list={leavers} kind="leaver" />
        )}
      </section>

      <section className="section" aria-labelledby="creep-risk">
        <div className="section-head">
          <h2 id="creep-risk">Movers still holding old access (privilege creep)</h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={creep.length === 0}
            onClick={() =>
              downloadText(
                `privilege-creep-${stamp}.csv`,
                exposureCsv('mover', creep, store.personById, CATALOG),
              )
            }
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            CSV
          </button>
        </div>
        <p className="hint">
          Old access must be removed within five business days of the move. Items granted by hand outside any
          role template are removed too.
        </p>
        {creep.length === 0 ? (
          <Empty title="No mover holds old access" />
        ) : (
          <ExposureTable list={creep} kind="mover" />
        )}
      </section>

      <section className="section" aria-labelledby="licence-risk">
        <div className="section-head">
          <h2 id="licence-risk">Licence reclaim</h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => downloadText(`licence-reclaim-${stamp}.csv`, licenceCsv(report))}
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            CSV
          </button>
        </div>
        <p className="hint">
          Freed seats go to pending joiners first, which avoids a purchase. Seats nobody is waiting for can be
          cut at the next billing date: monthly plans next month, annual plans at renewal.
        </p>
        <div className="table-wrap">
          <table className="board licence-table">
            <thead>
              <tr>
                <th scope="col">Licence</th>
                <th scope="col" className="num">
                  Seats
                </th>
                <th scope="col" className="num">
                  In use
                </th>
                <th scope="col" className="num">
                  Free
                </th>
                <th scope="col" className="num">
                  Waiting
                </th>
                <th scope="col" className="num">
                  Reclaimed
                </th>
                <th scope="col" className="num">
                  Avoided buys / yr
                </th>
                <th scope="col">Cut surplus</th>
                <th scope="col" className="num">
                  Leaking
                </th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.licence.id}>
                  <td>
                    <span className="cell-main">{r.licence.name}</span>
                    <span className="cell-sub">
                      {money(r.licence.monthlyCost)} per seat per month, {r.licence.billing}
                    </span>
                  </td>
                  <td className="num">{r.licence.seats}</td>
                  <td className="num">{r.assigned}</td>
                  <td className="num">{r.available}</td>
                  <td className="num">
                    {r.demand}
                    {r.purchaseNeeded > 0 && (
                      <span className="cell-sub bad-text">buy {r.purchaseNeeded}</span>
                    )}
                  </td>
                  <td className="num">{r.reclaimed}</td>
                  <td className="num">{money(r.avoidedAnnual)}</td>
                  <td>
                    {r.surplus > 0 ? (
                      <>
                        <span className="cell-main">
                          {r.surplus} seat{r.surplus === 1 ? '' : 's'}, {money(r.cutAnnual)} / yr
                        </span>
                        <span className="cell-sub">from {fmtDayYear(r.cutFrom)}</span>
                      </>
                    ) : (
                      <span className="cell-sub">No surplus</span>
                    )}
                  </td>
                  <td className="num">
                    {r.leakSeats ? (
                      <>
                        <span className="cell-main bad-text">{r.leakSeats}</span>
                        <span className="cell-sub">
                          {r.leakCost > 0 ? money2(r.leakCost) : 'under a day'}
                        </span>
                      </>
                    ) : (
                      '0'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td colSpan={4} />
                <td className="num">{report.totals.reclaimed}</td>
                <td className="num">{money(report.totals.avoidedAnnual)}</td>
                <td>{money(report.totals.cutAnnual)} / yr</td>
                <td className="num">{money2(report.totals.leakCost)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
