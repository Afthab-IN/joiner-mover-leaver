import type { ReactNode } from 'react';
import type { SlaStatus } from '../domain/sla';
import type { CaseType, Owner } from '../domain/types';
import { LINE_LABEL } from '../domain/workflows';
import { slaText } from '../lib/format';

/** Line plate: the line's colour as a station dot plus its name, like a platform sign. */
export function LinePlate({ type, size = 'md' }: { type: CaseType; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`lineplate lineplate-${size} line-${type}`} aria-hidden="true">
      <span className="lineplate-dot" />
      <span className="lineplate-name">{LINE_LABEL[type]}</span>
    </span>
  );
}

/** Small square line marker with a letter, used inline in tables. */
export function LineMark({ type }: { type: CaseType }) {
  return (
    <span className={`line-mark line-${type}`} title={`${LINE_LABEL[type]} line`}>
      {LINE_LABEL[type][0]}
      <span className="sr-only"> {LINE_LABEL[type]}</span>
    </span>
  );
}

export function SlaChip({ sla, compact = false }: { sla: SlaStatus; compact?: boolean }) {
  if (sla.state === 'not-applicable') return <span className="sla sla-na">Not needed</span>;
  return (
    <span className={`sla sla-${sla.state}`}>
      {sla.state === 'breached' && <span className="sla-flag" aria-hidden="true" />}
      {compact && sla.state === 'breached' ? 'Past SLA' : slaText(sla)}
    </span>
  );
}

export function OwnerChip({ owner }: { owner: Owner }) {
  return <span className={`owner owner-${owner.toLowerCase()}`}>{owner}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-track" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: ReactNode;
  tone?: string;
  sub?: ReactNode;
}) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}
