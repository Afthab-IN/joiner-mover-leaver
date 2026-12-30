# Joiner Mover Leaver

Identity lifecycle orchestrator for a clinic IT team: every hire, role change and exit runs along a metro-style line, with owners, dependencies, deadlines and a tamper-evident audit trail.

**Live demo:** https://joiner-mover-leaver.vercel.app

Cedarline Health is a fictional outpatient group with 9 clinics, a remote revenue-cycle team and 162 staff. Every person, vendor and case in the demo is made up, and the data never leaves your browser.

![Network status: line status board, headline risks and where open cases sit on each line](docs/screenshots/network-overview.png)

## The problem

In a small healthcare group, access changes are where audits fail. HR tells IT about a leaver by email, someone disables the account "later", and the EHR login, the claims portal and the shared vault stay open. A medical assistant becomes a nurse and quietly keeps the old front-desk access alongside the new clinical access: privilege creep, one move at a time. New hires arrive to no laptop because nobody knew the device step was waiting on an approval.

The steps themselves are known. What is missing is a single place that says which steps exist for each kind of change, who owns each one, which ones can start now, which ones are late, and what exactly was granted, removed or left behind.

## What it does

- **Three lines, one network.** Joiners (pre-start provisioning, approvals, device prep, training, welcome kit, day-1 checklist), movers (diff of old role against new, approvals, grant, remove, device migration, attestation) and leavers (same-day access cut, app revocation, mailbox delegation, data handover, device collection and wipe, licence reclaim, final checklist). Each case is drawn as a metro map: stations are steps, branches are steps that can run in parallel, and the map is laid out from the workflow's dependency graph.
- **Steps with owners, dependencies, SLAs and blockers.** Every station has an owner (IT, HR or the manager), the steps it waits on, a deadline and an optional blocker with a reason. A station cannot be completed while it is blocked, while an approval is undecided, or while its dependencies are open. Deadlines run on business hours (or the calendar clock where it matters, such as cutting access within one hour of an involuntary exit).
- **Role-based access templates.** Medical assistant, nurse, provider, front desk, biller, care coordinator, clinic manager and back-office roles, each listing apps, groups, licences, hardware and training. Templates inherit from building blocks (everyone, frontline, clinical), and a more specific template replaces an inherited access level rather than stacking a second one. Clinic groups resolve per site.
- **Mover diff.** Add, remove and keep, worked out from the person's actual access, not just the old template, so access granted by hand outside any template is flagged and removed too. Elevated and restricted items need a named approver before they are granted.
- **Device migration sub-flow.** When a move changes the primary device, the migration station tracks six stages in order (backup confirmed, compatibility checks, management agent installed, profile sign-in, apps verified, user sign-off). A failed stage raises a blocker with the reason, and retrying clears it.
- **Risk view.** Leavers whose access is still open past the deadline (critical if sign-in is still on), movers past the five-day removal deadline, and licence reclaim: seats freed in the last 90 days, how many go straight to pending joiners (a purchase avoided), the surplus you can cut at the next billing date, and seats still sitting on people who already left. Each table exports to CSV.
- **Audit trail per person and per case.** Every action is an event sealed into a SHA-256 hash chain; the app verifies the chain and shows when it breaks. Each case exports as JSON (case, person, steps, actions and its audit events) or CSV, and prints as a clean case report.
- **A demo clock.** Move time forward an hour or a day to watch deadlines pass and the line status change from "Good service" to "Severe delays", then go back to the start.
- **New case intake** for all three lines, with validation (weekday dates, no start today, duplicate names, a move that changes nothing) and a live preview of how many items will be granted or removed.

![Involuntary leaver: the access cut station is past its deadline](docs/screenshots/leaver-case-map.png)

![Mover diff with approvals and the device migration sub-flow](docs/screenshots/mover-diff-migration.png)

![Risk view: open leaver access, privilege creep and licence reclaim](docs/screenshots/risk-view.png)

## How it works

```mermaid
flowchart LR
  tpl["Role templates<br/>(inheritance, overrides, site groups)"] --> resolve["resolveTemplate()"]
  resolve --> open["openCase()"]
  person["Person's current access"] --> diff["diffAccess()<br/>add / remove / keep"]
  resolve --> diff
  diff --> open
  wf["Workflow definitions<br/>(steps, owners, SLAs)"] --> dag["DAG checks<br/>topo order, cycles, layout"]
  dag --> open
  open --> ops["Pure case operations<br/>start, approve, complete, block, migrate"]
  ops --> audit["Audit events<br/>SHA-256 hash chain"]
  ops --> db[("IndexedDB<br/>people, cases, audit")]
  db --> views["Metro maps, risk view,<br/>licence reclaim, exports"]
```

- **Everything runs in the browser.** There is no server and no API. People, cases and the audit log live in IndexedDB through Dexie. If IndexedDB is blocked (some private windows) the app runs in memory and says so. "Reset demo data" in the top bar wipes the store and reseeds it.
- **Deterministic seed.** The demo is built from a fixed seed relative to today's date, so a fresh load always tells the same story: an involuntary exit whose access cut is already late, a leaver whose laptop has not come back, a mover still holding front-desk access five days after becoming a nurse, a new hire whose laptop is backordered, and closed cases from recent weeks.
- **Workflows are graphs.** Each workflow is a set of steps with dependencies. The domain validates the graph (unknown dependencies, duplicate ids, cycles with the cycle path reported), sorts it in a stable order, finds the critical path used as the map's trunk, and assigns branch lanes so no track runs through a station it does not serve.
- **Case operations are pure functions.** `startStep`, `decideApproval`, `completeAction`, `completeStep`, `raiseBlocker`, `advanceMigration` and the rest take a case and return either a new case plus audit events, or an error that the UI shows as is. The React views never decide anything themselves.
- **SLA clocks** run Monday to Friday, 08:00 to 17:00 UTC for business-hour deadlines, or on the calendar for urgent ones. A step is on track, due soon (4 business hours or less), breached, met or met late.

### Project layout

```
src/
  domain/      templates, diff, DAG, SLA, workflows, cases, licences, risk, audit, seed, exports (+ tests)
  state/       Dexie database and the React store
  components/  shell, metro map, new case form, shared UI
  views/       one lazily loaded file per page
  styles/      the whole theme, including print styles
e2e/           Playwright smoke tests and the README screenshot script
```

## Framework mapping

| Feature                                                      | HIPAA Security Rule (45 CFR)                                                                          | SOC 2 (2017 TSC)                                                   | ISO/IEC 27001:2022 Annex A                                   |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| Role templates and approvals before granting                 | 164.308(a)(4)(ii)(B) Access authorization; 164.308(a)(4)(ii)(C) Access establishment and modification | CC6.1 Logical access; CC6.2 Registration and authorization         | A.5.15 Access control; A.5.18 Access rights                  |
| Joiner provisioning from a template, with a manager sign-off | 164.308(a)(3)(ii)(A) Authorization and supervision; 164.308(a)(4)(ii)(C)                              | CC6.2                                                              | A.5.16 Identity management; A.5.18                           |
| Mover diff, removal deadline and privilege creep view        | 164.308(a)(4)(ii)(C) Access establishment and modification                                            | CC6.3 Role-based access, least privilege, removal on change        | A.5.18; A.8.2 Privileged access rights                       |
| Leaver access cut within the deadline                        | 164.308(a)(3)(ii)(C) Termination procedures                                                           | CC6.2 (removal when no longer authorized); CC6.3                   | A.5.18; A.6.5 Responsibilities after termination or change   |
| Device collection, wipe and device migration stages          | 164.310(d)(1) Device and media controls; 164.310(d)(2)(i) Disposal; 164.310(d)(2)(ii) Media re-use    | CC6.5 Disposal of assets; CC6.7 Restricting data movement          | A.5.11 Return of assets; A.7.14 Secure disposal or re-use    |
| Mailbox delegation and data handover                         | 164.308(a)(7)(ii)(B) Disaster recovery plan (continuity of records); 164.312(c)(1) Integrity          | CC6.1                                                              | A.5.11; A.6.5                                                |
| Hash-chained audit trail and per-case export                 | 164.312(b) Audit controls; 164.308(a)(1)(ii)(D) Information system activity review                    | CC7.2 Monitoring of system components; CC4.1 Monitoring activities | A.8.15 Logging                                               |
| Training assigned per role                                   | 164.308(a)(5)(i) Security awareness and training                                                      | CC1.4 Commitment to competence; CC2.2 Internal communication       | A.6.3 Information security awareness, education and training |

The mapping is a practical reading of which control each feature gives evidence for. It is not legal advice and does not make an organisation compliant on its own.

## Run it locally

Requires Node 22 and pnpm.

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install
pnpm dev          # http://localhost:5402
```

Other scripts:

| Script             | What it does                                                                       |
| ------------------ | ---------------------------------------------------------------------------------- |
| `pnpm build`       | Typecheck and build the static site into `dist/`                                   |
| `pnpm preview`     | Serve the build on port 5402 with the same security headers as production          |
| `pnpm lint`        | ESLint and Prettier check                                                          |
| `pnpm typecheck`   | TypeScript in strict mode, no emit                                                 |
| `pnpm test`        | Unit tests (Vitest)                                                                |
| `pnpm test:e2e`    | Builds, serves and runs the Playwright smoke tests in your installed Google Chrome |
| `pnpm screenshots` | Regenerates the README screenshots                                                 |

No environment variables, keys or accounts are needed.

## Tests

- **161 unit tests** in `src/domain/` cover:
  - role template resolution: inheritance order, diamond inheritance resolved once, cycles reported with their path, a specific level replacing an inherited one, excludes by item or whole system, and per-site groups;
  - the mover diff: add, remove and keep, level changes, access granted by hand outside any template, training never removed, which items need approval, and device changes;
  - the workflow DAG: stable topological order, cycle detection, unknown and duplicate steps, depths, the critical path, downstream steps, and map layout (no track runs through a station it does not serve);
  - SLA clocks: business hours across nights and weekends, calendar deadlines, due soon, breached, met and met late;
  - case operations: every guard (locked, blocked, undecided approval, migration stages left), approvals, blockers, migration failures and retries, and closing a case;
  - licence reclaim math: freed seats, seats that stay held during a level change, avoided purchases, surplus and its next billing date, and leaking seats on people who have left;
  - risk (leaver exposure severity, privilege creep), the SHA-256 implementation against the FIPS test vectors, the audit hash chain (edited, deleted and re-hashed events), CSV escaping and formula injection, exports, intake validation and the seed's consistency.
- **21 Playwright smoke tests** run against the production build served with the production Content Security Policy. They cover the overview and Start here panel, keyboard selection on the map, cutting access for the involuntary leaver and seeing the risk clear, blockers that stop a station, mover approvals, device migration failure and progress, new joiner intake with validation, the demo clock and reset, exports, the print layout, role templates and the change preview, people and person audit trails, the not-found page, no sideways scrolling at 375px on six routes, and a check that the built HTML has no inline scripts. Any console error or CSP violation fails the test.
- CI (`.github/workflows/ci.yml`) runs install, lint, typecheck, unit tests, build and the smoke tests on every push.

## Security notes

- **No server, no data leaves the browser.** Everything is stored in this browser's IndexedDB. There is no analytics, tracking or third-party request.
- **Strict headers** (see `vercel.json`, also applied by `pnpm preview`):
  - `Content-Security-Policy` with `default-src 'self'`, `script-src 'self'` and `style-src 'self'` (no `unsafe-inline`), `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
  - `Strict-Transport-Security` (two years, preload), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
  - `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` set to `same-origin`.
  - `Permissions-Policy` disabling camera, microphone, geolocation, payment, USB, serial and Bluetooth.
- **No inline scripts or data URIs.** The build never inlines assets, so fonts and icons load from the site itself under the CSP. The metro map is plain SVG styled by class names.
- **Tamper-evident audit log.** Each event stores the hash of the previous one, so editing, deleting or reordering an event breaks the chain, and the app says so.
- **CSV exports guard against formula injection**: cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps treat them as text.
- **Fonts are self-hosted** (Figtree and DM Mono via Fontsource). No font CDN.
- **Honest limits.** This is a single-user demo with no sign-in. "Acting as" is a picker, so who approved or completed a step is chosen rather than proven, and anyone with the browser can reset the data. In a real deployment the actor would come from the identity provider, approvals would be enforced per approver, and the audit log would be written somewhere the people in it cannot edit. The demo tracks the work; it does not call any directory or SaaS admin API.

## Built by

Built by [Syed Afthab](https://afthab-in.github.io/).

MIT licensed. See [LICENSE](LICENSE).
