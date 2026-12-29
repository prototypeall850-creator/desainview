import { useState } from 'react';
import { Check, Copy, Terminal, X } from 'lucide-react';

const AGENTS = ['Claude Code', 'Codex', 'Cursor', 'Gemini CLI', 'Antigravity', 'Windsurf', 'GitHub Copilot', 'OpenCode', 'Lainnya'];

export function SyncCodebaseStepper({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [agent, setAgent] = useState('Claude Code');
  const [copied, setCopied] = useState(false);

  const promptText = `Sinkronkan proyek lokal ini ke DesainView (${agent}):
1. Baca PRD.md dan tasks/TASKS.md dari bundle ZIP yang diekspor.
2. Konfirmasi daftar fitur dan task yang belum selesai.
3. Eksekusi task prioritas "high" satu per satu dan jalankan test.`;

  const copy = () => {
    navigator.clipboard.writeText(promptText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Terminal size={16} style={{ color: 'var(--cd-primary)' }} />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>Sync Codebase</strong>
          <span className="dv-pill">{step === 1 ? '1 · Pilih agent' : step === 2 ? '2 · Salin prompt' : '3 · Selesai'}</span>
        </div>
        <button className="dv-btn dv-btn-ghost" onClick={onClose}>
          <X size={16} /> Tutup
        </button>
      </div>

      {step === 1 && (
        <div>
          <p style={{ fontSize: 13.5, color: 'var(--cd-on-surface-variant)', marginTop: 0 }}>Pilih coding agent yang kamu pakai:</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
            {AGENTS.map((a) => (
              <button key={a} className={`dv-btn ${agent === a ? 'dv-btn-primary' : ''}`} style={{ justifyContent: 'flex-start' }} onClick={() => setAgent(a)}>
                {a}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <button className="dv-btn dv-btn-primary" onClick={() => setStep(2)}>Lanjut → Salin prompt</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <p style={{ fontSize: 13.5, color: 'var(--cd-on-surface-variant)', marginTop: 0 }}>
            Tempel prompt ini ke <strong>{agent}</strong>:
          </p>
          <pre style={{ background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', borderRadius: 12, padding: 14, fontSize: 12.5, whiteSpace: 'pre-wrap' }}>
            {promptText}
          </pre>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
            <button className="dv-btn" onClick={() => setStep(1)}>← Ganti agent</button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="dv-btn" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Tersalin!' : 'Salin'}</button>
              <button className="dv-btn dv-btn-primary" onClick={() => setStep(3)}>Sudah ditempel</button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <span className="dv-pill dv-pill-success" style={{ marginBottom: 10 }}>
            <Check size={14} /> Panduan siap dipakai untuk {agent}
          </span>
          <div style={{ marginTop: 12 }}>
            <button className="dv-btn dv-btn-primary" onClick={onClose}>Selesai</button>
          </div>
        </div>
      )}
    </div>
  );
}
