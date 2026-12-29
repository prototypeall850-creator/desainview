import { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Minus, Plus, Sparkles, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Feature } from '@desainview/shared';

export function RoadmapTab({ features, hasPrd, busy, readOnly, onGenerate }: { features: Feature[]; hasPrd: boolean; busy: boolean; readOnly?: boolean; onGenerate: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<Feature | null>(null);
  const [openDetails, setOpenDetails] = useState(true);

  const roots = features.filter((f) => !f.parentId);
  const phases = [1, 2, 3].map((phase) => ({ phase, items: roots.filter((f) => f.phase === phase) }));

  if (features.length === 0) {
    return (
      <div style={{ padding: 56, textAlign: 'center' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500, margin: 0 }}>Roadmap belum dibuat</h3>
        <p style={{ color: 'var(--cd-on-surface-variant)', margin: '8px auto 20px', maxWidth: 420 }}>
          {hasPrd ? 'Pecah PRD menjadi fitur utama dan sub-fitur per fase.' : 'Buat PRD dulu sebelum men-generate Roadmap.'}
        </p>
        {!readOnly && hasPrd && (
          <button className="dv-btn dv-btn-primary" disabled={busy} onClick={onGenerate}><Sparkles size={15} /> {busy ? 'Membuat Roadmap...' : 'Generate Roadmap'}</button>
        )}
      </div>
    );
  }

  return (
    <div className="dv-dot-canvas" style={{ position: 'relative', height: '100%', overflow: 'auto', padding: 28 }}>
      <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', minWidth: 860 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24 }}>
          <div className="dv-card" style={{ width: 250, borderColor: 'var(--cd-primary)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>1 Perencanaan</strong>
              <span className="dv-pill dv-pill-success" style={{ height: 22, fontSize: 11 }}>{hasPrd ? 'Selesai' : 'Siap'}</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginTop: 6 }}>PRD &amp; {roots.length} fitur utama</div>
            <button className="dv-btn dv-btn-ghost" style={{ minHeight: 32, padding: '0 8px', fontSize: 12, marginTop: 8 }} onClick={() => setOpenDetails((v) => !v)}>
              {openDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />} {openDetails ? 'Tutup rincian' : 'Buka rincian'}
            </button>
          </div>
          <ArrowRight size={20} style={{ color: 'var(--cd-outline)', flexShrink: 0 }} />
          <div className="dv-card" style={{ width: 240 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>2 Prototipe</strong>
              <span className="dv-pill" style={{ height: 22, fontSize: 11 }}>Opsional</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginTop: 6 }}>Desain interaktif react-jsx@1</div>
          </div>
          <ArrowRight size={20} style={{ color: 'var(--cd-outline)', flexShrink: 0 }} />
          <div className="dv-card" style={{ width: 250 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>3 Implementasi</strong>
              <span className="dv-pill dv-pill-accent" style={{ height: 22, fontSize: 11 }}>Siap</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginTop: 6 }}>{features.filter((f) => Boolean(f.parentId)).length} sub-fitur siap ke Task</div>
          </div>
        </div>

        {openDetails && (
          <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
            {phases.map(({ phase, items }) => (
              <div key={phase} style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="cd-tray-card" style={{ padding: 6 }}>
                  <div className="cd-tray-face" style={{ padding: 14 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--cd-primary)', fontWeight: 600 }}>Fase {phase}</div>
                    <div style={{ fontSize: 16, fontWeight: 600, fontFamily: 'var(--font-display)', marginTop: 2 }}>{phase === 1 ? 'MVP Inti' : phase === 2 ? 'Pengembangan' : 'Optimasi & Export'}</div>
                  </div>
                </div>
                {items.map((f) => {
                  const subs = features.filter((s) => s.parentId === f.id);
                  return (
                    <button key={f.id} className="dv-card" onClick={() => setSelected(f)} style={{ textAlign: 'left', cursor: 'pointer', padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>{f.name}</strong>
                        <span className="dv-pill" style={{ height: 22, fontSize: 11 }}>{f.priority}</span>
                      </div>
                      <p style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', margin: '6px 0 8px', lineHeight: 1.45 }}>{f.summary}</p>
                      {subs.map((sub) => (
                        <div key={sub.id} style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, background: 'var(--cd-surface-tray)', marginTop: 4 }}>• {sub.name}</div>
                      ))}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ position: 'fixed', right: 20, bottom: 20, display: 'flex', alignItems: 'center', gap: 4, padding: 4, borderRadius: 999, background: 'var(--cd-surface-card)', border: '1px solid var(--cd-hairline)', boxShadow: '0 8px 20px -8px var(--cd-shadow)' }}>
        <button className="dv-btn dv-btn-ghost" style={{ minHeight: 34, padding: '0 10px' }} onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}><Minus size={14} /></button>
        <span className="cd-tabular" style={{ fontSize: 12, minWidth: 42, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
        <button className="dv-btn dv-btn-ghost" style={{ minHeight: 34, padding: '0 10px' }} onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(1)))}><Plus size={14} /></button>
      </div>

      {selected && (
        <div className="dv-modal-backdrop" onClick={() => setSelected(null)}>
          <div className="dv-modal" style={{ width: 'min(540px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>{selected.name}</h3>
              <button className="dv-btn dv-btn-ghost" onClick={() => setSelected(null)}><X size={16} /></button>
            </div>
            <div className="dv-markdown" style={{ marginTop: 12, fontSize: 14 }}><ReactMarkdown>{selected.spec}</ReactMarkdown></div>
          </div>
        </div>
      )}
    </div>
  );
}
