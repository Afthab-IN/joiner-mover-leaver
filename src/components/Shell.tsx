import { ArrowCounterClockwise, Clock, Plus } from '@phosphor-icons/react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { fmtDateTime } from '../lib/format';
import { ACTORS, useStore } from '../state/store';

const NAV = [
  { to: '/', label: 'Network', end: true },
  { to: '/cases', label: 'Cases' },
  { to: '/risk', label: 'Risk' },
  { to: '/roles', label: 'Role templates' },
  { to: '/people', label: 'People' },
];

export function Shell({ children }: { children: ReactNode }) {
  const store = useStore();
  const [confirmReset, setConfirmReset] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const shifted = store.clock && store.clock !== store.seedClock;

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-rule" aria-hidden="true">
          <span className="line-joiner" />
          <span className="line-mover" />
          <span className="line-leaver" />
        </div>
        <div className="topbar-inner">
          <NavLink to="/" className="brand" aria-label="Joiner Mover Leaver, network overview">
            <svg className="brand-mark" viewBox="0 0 44 44" aria-hidden="true">
              <path d="M4 10 H18 L30 22 H40" className="brand-line brand-joiner" />
              <path d="M4 22 H40" className="brand-line brand-mover" />
              <path d="M4 34 H18 L30 22" className="brand-line brand-leaver" />
              <circle cx="30" cy="22" r="5.5" className="brand-hub" />
            </svg>
            <span className="brand-text">
              <strong>Joiner Mover Leaver</strong>
              <span>Cedarline Health identity lifecycle</span>
            </span>
          </NavLink>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className="nav-link">
                {n.label}
              </NavLink>
            ))}
          </nav>
          <NavLink to="/cases?new=1" className="btn btn-ink btn-new">
            <Plus size={16} weight="bold" aria-hidden="true" />
            New case
          </NavLink>
        </div>
        <div className="controlbar">
          <div className="clock" aria-label="Demo clock">
            <Clock size={18} weight="bold" aria-hidden="true" />
            <span className="clock-label">Demo clock</span>
            <time className="clock-time" dateTime={store.clock} aria-live="polite">
              {store.clock ? fmtDateTime(store.clock) : ''}
            </time>
            <button type="button" className="btn btn-sm" onClick={() => store.advanceClock(1)}>
              +1 hour
            </button>
            <button type="button" className="btn btn-sm" onClick={() => store.advanceClock(24)}>
              +1 day
            </button>
            {shifted && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => store.resetClock()}>
                <ArrowCounterClockwise size={14} weight="bold" aria-hidden="true" />
                Back to start
              </button>
            )}
          </div>
          <div className="controlbar-right">
            <label className="actor">
              <span>Acting as</span>
              <select value={store.actor} onChange={(e) => store.setActor(e.target.value)}>
                {ACTORS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={`btn btn-sm ${confirmReset ? 'btn-danger' : 'btn-ghost'}`}
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                setConfirmReset(false);
                void store.resetDemo();
              }}
            >
              {confirmReset ? 'Click again to reset' : 'Reset demo data'}
            </button>
          </div>
        </div>
        {!store.persistent && (
          <p className="banner" role="note">
            This browser blocks local storage, so changes last until you close the tab.
          </p>
        )}
        {store.error && store.status === 'ready' && (
          <p className="banner banner-error" role="alert">
            {store.error}
          </p>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="footer">
        <span>
          Cedarline Health is fictional. Every person and case here is synthetic and stays in this browser.
        </span>
        <a href="https://afthab-in.github.io/">Built by Syed Afthab</a>
      </footer>
      <div className="toasts" role="status" aria-live="polite">
        {store.toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
