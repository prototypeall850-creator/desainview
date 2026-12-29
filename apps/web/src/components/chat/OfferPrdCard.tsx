import { FileText, Sparkles } from 'lucide-react';

export function OfferPrdCard({
  reason,
  hasPrd,
  busy,
  onGenerate,
}: {
  reason: string;
  hasPrd: boolean;
  busy: boolean;
  onGenerate: () => void;
}) {
  return (
    <div style={{ marginTop: 10, padding: 14, borderRadius: 'var(--r-lg)', background: 'var(--cd-tint)', border: '1px solid rgba(18,87,227,0.22)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <FileText size={16} style={{ color: 'var(--cd-primary)' }} />
        <strong style={{ fontSize: 14, color: 'var(--cd-on-surface)' }}>PRD siap dibuat!</strong>
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--cd-on-surface-variant)' }}>{reason}</p>
      <button className="dv-btn dv-btn-primary" disabled={busy} onClick={onGenerate} style={{ width: '100%' }}>
        <Sparkles size={14} />
        {busy ? 'Menulis PRD + Roadmap + Task...' : hasPrd ? 'Generate Ulang PRD' : 'Buat PRD, Roadmap & Task'}
      </button>
    </div>
  );
}
