import { useState } from 'react';
import { Check, LayoutTemplate, Palette, X } from 'lucide-react';
import type { DesignSystemPreset, DesignTemplate } from '@desainview/shared';

export function ComposerModal({
  templates,
  systems,
  selectedTemplateId,
  selectedSystemId,
  onSelect,
  onClose,
}: {
  templates: DesignTemplate[];
  systems: DesignSystemPreset[];
  selectedTemplateId: string | null;
  selectedSystemId: string | null;
  onSelect: (opts: { templateId: string | null; systemId: string | null }) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'system' | 'template'>('system');

  return (
    <div className="dv-modal-backdrop" onClick={onClose}>
      <div className="dv-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500 }}>
              Pilih Template atau Design System
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--cd-on-surface-variant)' }}>
              Atau biarkan agent memilih gaya visual yang paling sesuai.
            </p>
          </div>
          <button className="dv-btn dv-btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="cd-segmented">
            <button data-active={tab === 'system'} onClick={() => setTab('system')}>
              <Palette size={14} /> Design System ({systems.length})
            </button>
            <button data-active={tab === 'template'} onClick={() => setTab('template')}>
              <LayoutTemplate size={14} /> Template ({templates.length})
            </button>
          </div>
          <button className="dv-btn" style={{ marginLeft: 'auto' }} onClick={() => { onSelect({ templateId: null, systemId: null }); onClose(); }}>
            Biar Agent yang Pilih
          </button>
        </div>

        {tab === 'system' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
            {systems.map((sys) => {
              const active = selectedSystemId === sys.id;
              return (
                <button
                  key={sys.id}
                  onClick={() => { onSelect({ templateId: selectedTemplateId, systemId: sys.id }); onClose(); }}
                  style={{
                    textAlign: 'left',
                    padding: 16,
                    borderRadius: 'var(--r-lg)',
                    background: active ? 'var(--cd-tint)' : 'var(--cd-surface)',
                    border: `1px solid ${active ? 'var(--cd-primary)' : 'var(--cd-hairline)'}`,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 15, fontFamily: 'var(--font-display)' }}>{sys.name}</strong>
                    {active && <Check size={16} style={{ color: 'var(--cd-primary)' }} />}
                  </div>
                  <p style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', margin: '6px 0 12px', lineHeight: 1.45 }}>
                    {sys.description}
                  </p>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {sys.palette.map((hex, i) => (
                      <span key={i} style={{ flex: 1, height: 18, borderRadius: 5, background: hex, border: '1px solid rgba(11,18,32,0.08)' }} />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
            {templates.map((tpl) => {
              const active = selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  onClick={() => { onSelect({ templateId: tpl.id, systemId: selectedSystemId }); onClose(); }}
                  style={{
                    textAlign: 'left',
                    padding: 16,
                    borderRadius: 'var(--r-lg)',
                    background: active ? 'var(--cd-tint)' : 'var(--cd-surface)',
                    border: `1px solid ${active ? 'var(--cd-primary)' : 'var(--cd-hairline)'}`,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 15, fontFamily: 'var(--font-display)' }}>{tpl.name}</strong>
                    <span className="dv-pill" style={{ height: 22, fontSize: 11 }}>{tpl.isFree ? 'Gratis' : 'Pro'}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginBottom: 10 }}>
                    {tpl.category} · {tpl.pageCount} halaman
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {tpl.palette.map((hex, i) => (
                      <span key={i} style={{ flex: 1, height: 22, borderRadius: 5, background: hex }} />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
