import { useId, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { moverDiff } from '../domain/cases';
import { CATALOG, entitlement, JOB_ROLES, roleName, SITES, siteName } from '../domain/catalog';
import { addBusinessDays } from '../domain/dates';
import { validateIntake, type IntakeErrors, type IntakeForm } from '../domain/intake';
import { CTX } from '../domain/seed';
import { resolvedIds } from '../domain/templates';
import type { CaseType, Person, SiteId } from '../domain/types';
import { LINE_LABEL } from '../domain/workflows';
import { plural } from '../lib/format';
import { useStore } from '../state/store';

const TYPES: { type: CaseType; hint: string }[] = [
  { type: 'joiner', hint: 'New hire: provision access before day one' },
  { type: 'mover', hint: 'Role or site change: add, remove, keep' },
  { type: 'leaver', hint: 'Exit: cut access, collect devices, reclaim seats' },
];

function FieldError({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return (
    <span id={id} className="field-error" role="alert">
      {msg}
    </span>
  );
}

export function NewCase({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const navigate = useNavigate();
  const uid = useId();
  const today = store.clock.slice(0, 10);
  const [form, setForm] = useState<IntakeForm>({
    type: 'joiner',
    name: '',
    personId: '',
    roleId: '',
    site: '',
    effectiveDate: addBusinessDays(today, 10),
    termination: 'voluntary',
  });
  const [errors, setErrors] = useState<IntakeErrors>({});
  const [tried, setTried] = useState(false);

  const update = (patch: Partial<IntakeForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    if (tried) setErrors(validateIntake(next, store.people, store.cases, today));
  };

  const switchType = (type: CaseType) => {
    setTried(false);
    setErrors({});
    setForm((f) => ({
      ...f,
      type,
      roleId: '',
      site: '',
      personId: '',
      effectiveDate: type === 'leaver' ? addBusinessDays(today, 5) : addBusinessDays(today, 10),
    }));
  };

  const busy = useMemo(
    () => new Set(store.cases.filter((c) => !c.closedAt).map((c) => c.personId)),
    [store.cases],
  );
  const eligible = useMemo(
    () =>
      store.people
        .filter((p) => p.status === 'active' && !busy.has(p.id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [store.people, busy],
  );
  const person = store.personById.get(form.personId);

  const preview = useMemo(() => {
    try {
      if (form.type === 'joiner' && form.roleId && form.site) {
        const ids = resolvedIds(form.roleId, form.site, CTX.templates, CATALOG);
        const approvals = ids.filter((id) => entitlement(CATALOG, id).sensitivity !== 'standard').length;
        return `${plural(ids.length, 'item')} from the ${roleName(form.roleId)} template, ${approvals} need a data owner's approval.`;
      }
      if (form.type === 'mover' && person && form.roleId && form.site) {
        const d = moverDiff(person, form.roleId, form.site, CTX);
        const approvals = d.add.filter((x) => x.requiresApproval).length;
        const adHoc = d.remove.filter((x) => x.adHoc).length;
        return `Add ${d.add.length}, remove ${d.remove.length}, keep ${d.keep.length}. ${approvals} additions need approval${
          adHoc ? `, ${adHoc} hand-granted item${adHoc === 1 ? '' : 's'} will be removed` : ''
        }.`;
      }
      if (form.type === 'leaver' && person) {
        const items = person.grants.filter((g) => entitlement(CATALOG, g).kind !== 'training');
        const restricted = items.filter((g) => entitlement(CATALOG, g).sensitivity === 'restricted').length;
        return `${plural(items.length, 'item')} to revoke or collect, ${restricted} restricted.`;
      }
    } catch {
      return null;
    }
    return null;
  }, [form, person]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const errs = validateIntake(form, store.people, store.cases, today);
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = Object.keys(errs)[0];
      document.getElementById(`${uid}-${first}`)?.focus();
      return;
    }
    let target: Person | undefined = person;
    let newPerson: Person | undefined;
    if (form.type === 'joiner') {
      const name = form.name.trim().replace(/\s+/g, ' ');
      const n = store.people.length + 1;
      const site = form.site as SiteId;
      newPerson = {
        id: `p-${String(n).padStart(3, '0')}n`,
        name,
        email: `${name
          .toLowerCase()
          .replace(/[^a-z ]/g, '')
          .replace(/\s+/g, '.')}@cedarlinehealth.example`,
        roleId: form.roleId,
        site,
        managerId:
          store.people.find((m) => m.roleId === 'manager' && m.site === site && m.status === 'active')?.id ??
          null,
        status: 'pre-start',
        startDate: form.effectiveDate,
        grants: [],
      };
      target = newPerson;
    }
    if (!target) return;
    const c = store.createCase({
      type: form.type,
      person: target,
      effectiveDate: form.effectiveDate,
      ...(form.type === 'joiner' ? { toRoleId: form.roleId, newPerson } : {}),
      ...(form.type === 'mover' ? { toRoleId: form.roleId, toSite: form.site as SiteId } : {}),
      ...(form.type === 'leaver' ? { termination: form.termination } : {}),
    });
    store.toast(`${c.id} opened for ${target.name}.`);
    navigate(`/cases/${c.id}`);
  };

  const err = (k: keyof IntakeForm) =>
    errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${uid}-${k}-err` } : {};

  return (
    <section className={`panel new-case line-${form.type}`} aria-labelledby={`${uid}-title`}>
      <div className="panel-head">
        <h2 id={`${uid}-title`}>Open a new case</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Cancel
        </button>
      </div>
      <form onSubmit={submit} noValidate>
        <fieldset className="type-pick">
          <legend>Which line?</legend>
          {TYPES.map((t) => (
            <label key={t.type} className={`type-card line-${t.type}`}>
              <input
                type="radio"
                name="type"
                value={t.type}
                checked={form.type === t.type}
                onChange={() => switchType(t.type)}
              />
              <span className="type-name">{LINE_LABEL[t.type]}</span>
              <span className="type-hint">{t.hint}</span>
            </label>
          ))}
        </fieldset>

        <div className="form-grid">
          {form.type === 'joiner' ? (
            <div className="field">
              <label htmlFor={`${uid}-name`}>Full name</label>
              <input
                id={`${uid}-name`}
                value={form.name}
                autoComplete="off"
                onChange={(e) => update({ name: e.target.value })}
                {...err('name')}
              />
              <FieldError id={`${uid}-name-err`} msg={errors.name} />
            </div>
          ) : (
            <div className="field">
              <label htmlFor={`${uid}-personId`}>Person</label>
              <select
                id={`${uid}-personId`}
                value={form.personId}
                onChange={(e) => {
                  const p = store.personById.get(e.target.value);
                  update({ personId: e.target.value, site: form.type === 'mover' && p ? p.site : form.site });
                }}
                {...err('personId')}
              >
                <option value="">Choose someone</option>
                {eligible.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}, {roleName(p.roleId)}, {siteName(p.site)}
                  </option>
                ))}
              </select>
              <FieldError id={`${uid}-personId-err`} msg={errors.personId} />
            </div>
          )}

          {form.type !== 'leaver' && (
            <div className="field">
              <label htmlFor={`${uid}-roleId`}>{form.type === 'mover' ? 'New role' : 'Role'}</label>
              <select
                id={`${uid}-roleId`}
                value={form.roleId}
                onChange={(e) => update({ roleId: e.target.value })}
                {...err('roleId')}
              >
                <option value="">Choose a role</option>
                {JOB_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <FieldError id={`${uid}-roleId-err`} msg={errors.roleId} />
            </div>
          )}

          {form.type !== 'leaver' && (
            <div className="field">
              <label htmlFor={`${uid}-site`}>{form.type === 'mover' ? 'New site' : 'Site'}</label>
              <select
                id={`${uid}-site`}
                value={form.site}
                onChange={(e) => update({ site: e.target.value as SiteId })}
                {...err('site')}
              >
                <option value="">Choose a site</option>
                {SITES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {siteName(s.id)}
                  </option>
                ))}
              </select>
              <FieldError id={`${uid}-site-err`} msg={errors.site} />
            </div>
          )}

          <div className="field">
            <label htmlFor={`${uid}-effectiveDate`}>
              {form.type === 'joiner'
                ? 'Start date'
                : form.type === 'mover'
                  ? 'Effective date'
                  : 'Last working day'}
            </label>
            <input
              id={`${uid}-effectiveDate`}
              type="date"
              value={form.effectiveDate}
              min={today}
              onChange={(e) => update({ effectiveDate: e.target.value })}
              {...err('effectiveDate')}
            />
            <FieldError id={`${uid}-effectiveDate-err`} msg={errors.effectiveDate} />
          </div>

          {form.type === 'leaver' && (
            <fieldset className="field radio-row">
              <legend>Type of exit</legend>
              <label>
                <input
                  type="radio"
                  name="termination"
                  checked={form.termination === 'voluntary'}
                  onChange={() => update({ termination: 'voluntary' })}
                />
                Voluntary (access cut at 17:00 on the last day)
              </label>
              <label>
                <input
                  type="radio"
                  name="termination"
                  checked={form.termination === 'involuntary'}
                  onChange={() => update({ termination: 'involuntary', effectiveDate: today })}
                />
                Involuntary (access cut within one hour)
              </label>
            </fieldset>
          )}
        </div>

        <div className="form-foot">
          <p className="preview" aria-live="polite">
            {preview ?? 'Fill in the form to see what this case will do.'}
          </p>
          <button type="submit" className="btn btn-ink">
            Open {LINE_LABEL[form.type].toLowerCase()} case
          </button>
        </div>
      </form>
    </section>
  );
}
