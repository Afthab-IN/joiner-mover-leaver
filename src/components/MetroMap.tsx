import { useMemo, type KeyboardEvent } from 'react';
import type { CaseView, StepView } from '../domain/cases';
import { layoutMetro } from '../domain/dag';
import type { CaseType } from '../domain/types';
import { slaText } from '../lib/format';

const COL = 172;
const LANE = 104;
const PAD_X = 76;
const PAD_Y = 64;

/** Splits a station name over at most two lines. */
function wrap(title: string, max = 17): string[] {
  if (title.length <= max) return [title];
  const words = title.split(' ');
  let best: [string, string] = [title, ''];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      best = [a, b];
      bestDiff = diff;
    }
  }
  return best[1] ? best : [title];
}

function edgePath(x1: number, y1: number, x2: number, y2: number, branchOut: boolean): string {
  if (y1 === y2) return `M${x1} ${y1} H${x2}`;
  const dy = Math.abs(y2 - y1);
  if (x2 - x1 <= dy) return `M${x1} ${y1} L${x2} ${y2}`;
  if (branchOut) return `M${x1} ${y1} L${x1 + dy} ${y2} H${x2}`;
  return `M${x1} ${y1} H${x2 - dy} L${x2} ${y2}`;
}

const STATUS_WORD: Record<StepView['status'], string> = {
  done: 'done',
  skipped: 'not needed',
  locked: 'waiting on earlier steps',
  ready: 'ready to start',
  'in-progress': 'in progress',
  blocked: 'blocked',
};

export function MetroMap({
  type,
  view,
  selected,
  onSelect,
}: {
  type: CaseType;
  view: CaseView;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const steps = view.steps;
  const layout = useMemo(() => layoutMetro(steps.map((s) => s.def)), [steps]);
  const minLane = Math.min(0, ...layout.nodes.map((n) => n.lane));
  const maxLane = Math.max(0, ...layout.nodes.map((n) => n.lane));
  const width = PAD_X * 2 + (layout.cols - 1) * COL;
  const height = PAD_Y * 2 + (maxLane - minLane) * LANE + 40;
  const pos = new Map(
    layout.nodes.map((n) => [
      n.id,
      { x: PAD_X + n.col * COL, y: PAD_Y + 18 + (n.lane - minLane) * LANE, lane: n.lane },
    ]),
  );
  const byId = new Map(steps.map((s) => [s.def.id, s]));
  const ordered = [...layout.nodes].sort((a, b) => a.col - b.col || Math.abs(a.lane) - Math.abs(b.lane));

  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  };

  const finished = (id: string) => {
    const s = byId.get(id)?.status;
    return s === 'done' || s === 'skipped';
  };

  return (
    <div className={`metro line-${type}`}>
      <svg
        className="metro-svg"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="group"
        aria-label={`${view.case.id} line map: ${view.done} of ${view.total} stations done`}
      >
        <g className="tracks" aria-hidden="true">
          {layout.edges.map((e) => {
            const a = pos.get(e.from);
            const b = pos.get(e.to);
            if (!a || !b) return null;
            const d = edgePath(a.x, a.y, b.x, b.y, e.bend === 'start');
            const done = finished(e.from) && finished(e.to);
            return (
              <path
                key={`${e.from}-${e.to}`}
                d={d}
                className={`track ${e.trunk ? 'track-trunk' : 'track-branch'} ${done ? 'track-done' : 'track-todo'}`}
              />
            );
          })}
        </g>
        {ordered.map((n) => {
          const s = byId.get(n.id);
          const p = pos.get(n.id);
          if (!s || !p) return null;
          const below = p.lane >= 0;
          const gap = s.status === 'blocked' || selected === n.id ? 6 : 0;
          const lines = wrap(s.def.title);
          const late = s.sla.state === 'breached';
          const label = `${s.def.title}, ${STATUS_WORD[s.status]}, owner ${s.def.owner}, ${slaText(s.sla)}`;
          return (
            <g
              key={n.id}
              className={`station st-${s.status} ${selected === n.id ? 'st-selected' : ''} ${late ? 'st-late' : ''} ${
                s.def.deviceMigration ? 'st-interchange' : ''
              }`}
              transform={`translate(${p.x} ${p.y})`}
              role="button"
              tabIndex={0}
              aria-pressed={selected === n.id}
              aria-label={label}
              data-step={n.id}
              onClick={() => onSelect(n.id)}
              onKeyDown={(e) => onKey(e, n.id)}
            >
              <circle className="st-hit" r="34" />
              <circle className="st-halo" r="22" />
              {s.def.deviceMigration && <circle className="st-ring-outer" r="17" />}
              {s.status === 'blocked' ? (
                <rect className="st-blocked" x="-11" y="-11" width="22" height="22" transform="rotate(45)" />
              ) : (
                <circle className="st-dot" r="12" />
              )}
              {s.status === 'done' && <path className="st-check" d="M-5 0.5 L-1.5 4 L5.5 -4" />}
              {s.status === 'blocked' && <rect className="st-bar" x="-1.6" y="-6" width="3.2" height="8" />}
              {s.status === 'blocked' && <circle className="st-bar" cx="0" cy="5" r="1.7" />}
              {late && (
                <g className="st-late-tag" transform={`translate(0 ${below ? -30 - gap : 30 + gap})`}>
                  <rect x="-22" y="-9" width="44" height="18" rx="9" />
                  <text y="4" textAnchor="middle">
                    LATE
                  </text>
                </g>
              )}
              <text
                className="st-label"
                textAnchor="middle"
                y={below ? 32 + gap : -40 - gap - (lines.length - 1) * 15}
              >
                {lines.map((l, i) => (
                  <tspan key={i} x="0" dy={i === 0 ? 0 : 15}>
                    {l}
                  </tspan>
                ))}
              </text>
              <text
                className="st-meta"
                textAnchor="middle"
                y={below ? 32 + gap + lines.length * 15 + 2 : -24 - gap}
              >
                {s.def.owner}
                {s.status !== 'done' && s.status !== 'skipped' ? ` · ${shortSla(s)}` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function shortSla(s: StepView): string {
  if (s.sla.state === 'breached') return 'past SLA';
  if (s.status === 'locked') return 'waiting';
  if (s.status === 'blocked') return 'blocked';
  return slaText(s.sla).replace('Due in ', 'due in ');
}
