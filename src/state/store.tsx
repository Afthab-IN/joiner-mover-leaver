import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { seal } from '../domain/audit';
import { openCase, personAfter, type OpenCaseInput, type Result } from '../domain/cases';
import { localIsoDate } from '../domain/dates';
import { CTX, generateSeed, IT_TEAM } from '../domain/seed';
import type { AuditDraft, AuditEvent, Case, Person } from '../domain/types';
import { DATA_VERSION, JmlDb } from './db';

export interface DataState {
  people: Person[];
  cases: Case[];
  audit: AuditEvent[];
  /** Demo clock (ISO). SLA timers are measured against it. */
  clock: string;
  /** Where the clock started when the demo was seeded. */
  seedClock: string;
}

export const ACTORS = [
  `${IT_TEAM[0]} (IT)`,
  `${IT_TEAM[1]} (IT)`,
  `${IT_TEAM[2]} (IT Manager)`,
  'Lucia Ferreira (HR Director)',
  'Naomi Westbrook (Clinical Director)',
] as const;

export interface Toast {
  id: number;
  message: string;
}

export interface Store extends DataState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  persistent: boolean;
  actor: string;
  setActor(a: string): void;
  personById: Map<string, Person>;
  caseById: Map<string, Case>;
  /** Runs a case operation at the demo clock as the current actor. Returns an error message or null. */
  run(caseId: string, op: (c: Case, actor: string, now: string) => Result): string | null;
  createCase(input: Omit<OpenCaseInput, 'id' | 'openedAt' | 'actor'> & { newPerson?: Person }): Case;
  advanceClock(hours: number): void;
  resetClock(): void;
  resetDemo(): Promise<void>;
  toast(message: string): void;
  toasts: Toast[];
}

const StoreContext = createContext<Store | null>(null);

function seedState(): DataState {
  const s = generateSeed(localIsoDate(new Date()));
  return { people: s.people, cases: s.cases, audit: s.audit, clock: s.clock, seedClock: s.clock };
}

async function loadOrSeed(db: JmlDb): Promise<DataState> {
  const version = await db.meta.get('version');
  if (version?.value !== DATA_VERSION) {
    const fresh = seedState();
    await writeAll(db, fresh);
    return fresh;
  }
  const [people, cases, audit, clock, seedClock] = await Promise.all([
    db.people.toArray(),
    db.cases.toArray(),
    db.audit.orderBy('seq').toArray(),
    db.meta.get('clock'),
    db.meta.get('seedClock'),
  ]);
  if (!clock || !seedClock) {
    const fresh = seedState();
    await writeAll(db, fresh);
    return fresh;
  }
  cases.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
  return { people, cases, audit, clock: clock.value, seedClock: seedClock.value };
}

async function writeAll(db: JmlDb, s: DataState): Promise<void> {
  await db.transaction('rw', [db.people, db.cases, db.audit, db.meta], async () => {
    await Promise.all([db.people.clear(), db.cases.clear(), db.audit.clear()]);
    await db.people.bulkPut(s.people);
    await db.cases.bulkPut(s.cases);
    await db.audit.bulkPut(s.audit);
    await db.meta.bulkPut([
      { key: 'version', value: DATA_VERSION },
      { key: 'clock', value: s.clock },
      { key: 'seedClock', value: s.seedClock },
    ]);
  });
}

const ACTOR_KEY = 'jml.actor';

export function StoreProvider({ children }: { children: ReactNode }) {
  const dbRef = useRef<JmlDb | null>(null);
  const dataRef = useRef<DataState | null>(null);
  const [data, setData] = useState<DataState | null>(null);
  const [status, setStatus] = useState<Store['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [persistent, setPersistent] = useState(true);
  const [actor, setActorState] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTOR_KEY) ?? ACTORS[0];
    } catch {
      return ACTORS[0];
    }
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const commit = useCallback((next: DataState) => {
    dataRef.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = new JmlDb();
        await db.open();
        dbRef.current = db;
        const state = await loadOrSeed(db);
        if (!cancelled) {
          commit(state);
          setStatus('ready');
        }
      } catch {
        // Private browsing or blocked storage: run in memory so the demo still works.
        if (cancelled) return;
        try {
          dbRef.current = null;
          setPersistent(false);
          commit(seedState());
          setStatus('ready');
        } catch (inner) {
          setError(inner instanceof Error ? inner.message : String(inner));
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [commit]);

  const persist = useCallback((fn: (db: JmlDb) => Promise<unknown>) => {
    const db = dbRef.current;
    if (!db) return;
    fn(db).catch((e: unknown) => {
      setError(`Could not save to this browser's storage: ${e instanceof Error ? e.message : String(e)}`);
    });
  }, []);

  const store = useMemo<Store>(() => {
    const d: DataState = data ?? { people: [], cases: [], audit: [], clock: '', seedClock: '' };
    const personById = new Map(d.people.map((p) => [p.id, p]));
    const caseById = new Map(d.cases.map((c) => [c.id, c]));

    const append = (state: DataState, drafts: AuditDraft[]): AuditEvent[] => seal(state.audit, drafts);

    return {
      ...d,
      status,
      error,
      persistent,
      actor,
      personById,
      caseById,
      toasts,
      toast,
      setActor(a) {
        setActorState(a);
        try {
          localStorage.setItem(ACTOR_KEY, a);
        } catch {
          // Storage blocked: the choice lasts for this visit only.
        }
      },
      run(caseId, op) {
        const cur = dataRef.current;
        if (!cur) return 'Still loading.';
        const c = cur.cases.find((x) => x.id === caseId);
        if (!c) return 'Case not found.';
        const r = op(c, actor, cur.clock);
        if (!r.ok) return r.error;
        const person = cur.people.find((p) => p.id === c.personId);
        const nextPerson = person ? personAfter(person, r.case) : null;
        const events = append(cur, r.events);
        commit({
          ...cur,
          cases: cur.cases.map((x) => (x.id === caseId ? r.case : x)),
          people: nextPerson ? cur.people.map((p) => (p.id === nextPerson.id ? nextPerson : p)) : cur.people,
          audit: [...cur.audit, ...events],
        });
        persist(async (db) => {
          await db.transaction('rw', [db.cases, db.people, db.audit], async () => {
            await db.cases.put(r.case);
            if (nextPerson) await db.people.put(nextPerson);
            await db.audit.bulkPut(events);
          });
        });
        return null;
      },
      createCase(input) {
        const cur = dataRef.current;
        if (!cur) throw new Error('Still loading.');
        const prefix = { joiner: 'JN', mover: 'MV', leaver: 'LV' }[input.type];
        const used = cur.cases
          .filter((c) => c.type === input.type)
          .map((c) => Number(c.id.split('-')[1] ?? 0));
        const id = `${prefix}-${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
        const { newPerson, ...rest } = input;
        const people = newPerson ? [...cur.people, newPerson] : cur.people;
        const { case: c, events } = openCase({ ...rest, id, openedAt: cur.clock, actor }, CTX);
        const sealed = append(cur, events);
        commit({ ...cur, people, cases: [c, ...cur.cases], audit: [...cur.audit, ...sealed] });
        persist(async (db) => {
          await db.transaction('rw', [db.cases, db.people, db.audit], async () => {
            await db.cases.put(c);
            if (newPerson) await db.people.put(newPerson);
            await db.audit.bulkPut(sealed);
          });
        });
        return c;
      },
      advanceClock(hours) {
        const cur = dataRef.current;
        if (!cur) return;
        const clock = new Date(new Date(cur.clock).getTime() + hours * 3_600_000).toISOString();
        commit({ ...cur, clock });
        persist((db) => db.meta.put({ key: 'clock', value: clock }));
      },
      resetClock() {
        const cur = dataRef.current;
        if (!cur) return;
        commit({ ...cur, clock: cur.seedClock });
        persist((db) => db.meta.put({ key: 'clock', value: cur.seedClock }));
      },
      async resetDemo() {
        const fresh = seedState();
        commit(fresh);
        const db = dbRef.current;
        if (db) await writeAll(db, fresh);
        toast('Demo data reset to the seeded Cedarline cases.');
      },
    };
  }, [data, status, error, persistent, actor, toasts, toast, persist, commit]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
