import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { useStore } from './state/store';

const Overview = lazy(() => import('./views/Overview'));
const Cases = lazy(() => import('./views/Cases'));
const CaseDetail = lazy(() => import('./views/CaseDetail'));
const Risk = lazy(() => import('./views/Risk'));
const Roles = lazy(() => import('./views/Roles'));
const People = lazy(() => import('./views/People'));
const PersonDetail = lazy(() => import('./views/PersonDetail'));
const NotFound = lazy(() => import('./views/NotFound'));

function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="loading-line" aria-hidden="true" />
      Loading the network
    </div>
  );
}

export function App() {
  const store = useStore();
  return (
    <Shell>
      {store.status === 'loading' ? (
        <Loading />
      ) : store.status === 'error' ? (
        <div className="panel error-panel" role="alert">
          <h1>The demo could not start</h1>
          <p>{store.error}</p>
        </div>
      ) : (
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/cases" element={<Cases />} />
            <Route path="/cases/:id" element={<CaseDetail />} />
            <Route path="/risk" element={<Risk />} />
            <Route path="/roles" element={<Roles />} />
            <Route path="/roles/:id" element={<Roles />} />
            <Route path="/people" element={<People />} />
            <Route path="/people/:id" element={<PersonDetail />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      )}
    </Shell>
  );
}
