import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { api, getStoredAccessKey, setStoredAccessKey } from './lib/api';
import { HomePage } from './pages/HomePage';
import { WorkspacePage } from './pages/WorkspacePage';
import { PublicSharePage } from './pages/PublicSharePage';
import { BrandRing } from './components/clearday/BrandRing';

function parseRoute() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const planMatch = path.match(/^\/p\/([^/]+)/);
  if (planMatch) return { kind: 'plan' as const, id: planMatch[1], tab: params.get('doc') ?? undefined };
  const shareMatch = path.match(/^\/s\/([^/]+)/);
  if (shareMatch) return { kind: 'share' as const, slug: shareMatch[1] };
  return { kind: 'home' as const };
}

export function App() {
  const [route, setRoute] = useState(parseRoute);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiModel, setAiModel] = useState('');
  const [credits, setCredits] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState('');

  const navigate = (to: string) => {
    window.history.pushState({}, '', to);
    setRoute(parseRoute());
  };

  const loadMeta = () => {
    api.health().then(async (h) => {
      setAiConfigured(h.aiConfigured);
      setAiModel(h.aiModel);
      if (h.accessGate && !getStoredAccessKey()) {
        setLocked(true);
        return;
      }
      api.getDesignAccess()
        .then((a) => { setCredits(a.freeCredits); setLocked(false); })
        .catch((e) => { if (e?.status === 401) setLocked(true); });
    }).catch(() => {});
  };

  useEffect(() => {
    loadMeta();
    const onPop = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (locked) {
    return (
      <div className="cd-blueprint-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div className="cd-tray-card" style={{ width: 'min(420px, 100%)' }}>
          <div className="cd-tray-face with-wash" style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <BrandRing size={28} />
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>DesainView</strong>
            </div>
            <p style={{ color: 'var(--cd-on-surface-variant)', fontSize: 14, marginTop: 0, lineHeight: 1.55 }}>
              Untuk mendapatkan kode akses, silakan chat ke Instagram{' '}
              <a
                href="https://instagram.com/r.apithwin"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--cd-primary)', fontWeight: 600, textDecoration: 'none' }}
              >
                @r.apithwin
              </a>
              .
            </p>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && keyInput.trim()) {
                  api.unlock(keyInput).then(() => {
                    setStoredAccessKey(keyInput);
                    setKeyError('');
                    setLocked(false);
                    loadMeta();
                  }).catch((err) => {
                    setKeyError(err instanceof Error ? err.message : 'Kode akses salah.');
                  });
                }
              }}
              placeholder="Kode akses..."
              style={{ width: '100%', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--cd-outline)', marginBottom: 10 }}
            />
            {keyError && <div style={{ color: 'var(--cd-error)', fontSize: 12.5, marginBottom: 10 }}>{keyError}</div>}
            <button
              className="dv-btn dv-btn-primary"
              style={{ width: '100%' }}
              onClick={async () => {
                try {
                  await api.unlock(keyInput);
                  setStoredAccessKey(keyInput);
                  setKeyError('');
                  setLocked(false);
                  loadMeta();
                } catch (e) {
                  setKeyError(e instanceof Error ? e.message : 'Kode akses salah.');
                }
              }}
            >
              <Lock size={15} /> Buka Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (route.kind === 'plan') {
    return <WorkspacePage planId={route.id} initialTab={route.tab} aiConfigured={aiConfigured} aiModel={aiModel} credits={credits} onCreditsChanged={loadMeta} onHome={() => navigate('/')} />;
  }
  if (route.kind === 'share') {
    return <PublicSharePage slug={route.slug} aiConfigured={aiConfigured} aiModel={aiModel} onHome={() => navigate('/')} onForked={(id) => navigate(`/p/${id}`)} />;
  }
  return <HomePage aiConfigured={aiConfigured} aiModel={aiModel} credits={credits} onOpenPlan={(id, tab) => navigate(tab ? `/p/${id}?doc=${tab}` : `/p/${id}`)} />;
}
