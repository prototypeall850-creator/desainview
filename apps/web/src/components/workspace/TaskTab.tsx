import { useState } from 'react';
import { Check, Columns3, Copy, List, Sparkles, X } from 'lucide-react';
import type { Feature, Task, TaskStatus } from '@desainview/shared';

const COLUMNS: Array<{ status: TaskStatus; label: string; badge: string }> = [
  { status: 'todo', label: 'Belum mulai', badge: 'dv-pill' },
  { status: 'in_progress', label: 'Dikerjakan', badge: 'dv-pill dv-pill-accent' },
  { status: 'done', label: 'Selesai', badge: 'dv-pill dv-pill-success' },
  { status: 'failed', label: 'Gagal', badge: 'dv-pill dv-pill-error' },
];

export function TaskTab({
  features, tasks, hasRoadmap, busy, readOnly, onGenerate, onUpdateStatus, onBulkStatus,
}: {
  features: Feature[]; tasks: Task[]; hasRoadmap: boolean; busy: boolean; readOnly?: boolean;
  onGenerate: () => void; onUpdateStatus: (taskId: string, status: TaskStatus) => void; onBulkStatus: (taskIds: string[], status: TaskStatus) => void;
}) {
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [filterFeat, setFilterFeat] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [copied, setCopied] = useState(false);

  const rootFeatures = features.filter((f) => !f.parentId);
  const visible = filterFeat === 'all' ? tasks : tasks.filter((t) => t.featureId === filterFeat);
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  const toggleSelect = (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const copyPrompt = (prompt: string) => {
    navigator.clipboard.writeText(prompt).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  if (tasks.length === 0) {
    return (
      <div style={{ padding: 56, textAlign: 'center' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500, margin: 0 }}>Belum ada task</h3>
        <p style={{ color: 'var(--cd-on-surface-variant)', margin: '8px auto 20px', maxWidth: 420 }}>
          {hasRoadmap ? 'Pecah sub-fitur menjadi task teknis lengkap dengan prompt siap-paste.' : 'Generate Roadmap dulu sebelum membuat task.'}
        </p>
        {!readOnly && hasRoadmap && (
          <button className="dv-btn dv-btn-primary" disabled={busy} onClick={onGenerate}><Sparkles size={15} /> {busy ? 'Membuat Task...' : 'Generate Task'}</button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--cd-surface)' }}>
      <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--cd-hairline)', background: 'var(--cd-surface-card)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button className={`dv-btn ${filterFeat === 'all' ? 'dv-btn-primary' : ''}`} style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }} onClick={() => setFilterFeat('all')}>Semua ({tasks.length})</button>
        {rootFeatures.map((f) => (
          <button key={f.id} className={`dv-btn ${filterFeat === f.id ? 'dv-btn-primary' : ''}`} style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }} onClick={() => setFilterFeat(f.id)}>{f.name}</button>
        ))}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="dv-pill dv-pill-success cd-tabular">{doneCount}/{tasks.length} selesai</span>
          <div className="cd-segmented" style={{ height: 38, padding: 3 }}>
            <button style={{ height: 32, padding: '0 12px', fontSize: 12.5 }} data-active={view === 'kanban'} onClick={() => setView('kanban')}><Columns3 size={13} /> Kanban</button>
            <button style={{ height: 32, padding: '0 12px', fontSize: 12.5 }} data-active={view === 'list'} onClick={() => setView('list')}><List size={13} /> Daftar</button>
          </div>
        </div>
      </div>

      {selectedIds.length > 0 && !readOnly && (
        <div style={{ padding: '8px 18px', background: 'var(--cd-tint)', borderBottom: '1px solid var(--cd-hairline)', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <strong>{selectedIds.length} dipilih</strong>
          <button className="dv-btn" style={{ minHeight: 32, padding: '0 12px', fontSize: 12 }} onClick={() => setSelectedIds([])}>Batal</button>
          <select defaultValue="" onChange={(e) => { if (!e.target.value) return; onBulkStatus(selectedIds, e.target.value as TaskStatus); setSelectedIds([]); }} style={{ background: '#fff', border: '1px solid var(--cd-hairline-strong)', borderRadius: 8, padding: '5px 10px' }}>
            <option value="">Ubah status...</option>
            {COLUMNS.map((col) => <option key={col.status} value={col.status}>{col.label}</option>)}
          </select>
        </div>
      )}

      <div style={{ flex: 1, overflow: 'auto', padding: 18 }}>
        {view === 'kanban' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(230px, 1fr))', gap: 14 }}>
            {COLUMNS.map((col) => {
              const items = visible.filter((t) => t.status === col.status);
              return (
                <div key={col.status} style={{ background: 'var(--cd-surface-tray)', borderRadius: 'var(--r-lg)', padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 280 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 6px' }}>
                    <span className={col.badge}>{col.label}</span>
                    <span className="cd-tabular" style={{ fontSize: 12, color: 'var(--cd-on-surface-variant)' }}>{items.length}</span>
                  </div>
                  {items.map((t) => (
                    <div key={t.id} onClick={() => setActiveTask(t)} className="dv-card" style={{ padding: 14, cursor: 'pointer' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <input type="checkbox" checked={selectedIds.includes(t.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleSelect(t.id)} />
                        <div style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.4 }}>{t.title}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                        <span className="dv-pill" style={{ height: 22, fontSize: 11 }}>{t.layer}</span>
                        <span className="dv-pill" style={{ height: 22, fontSize: 11 }}>{t.priority}</span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visible.map((t) => (
              <div key={t.id} className="dv-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }} onClick={() => setActiveTask(t)}>
                <input type="checkbox" checked={selectedIds.includes(t.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleSelect(t.id)} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>{t.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--cd-on-surface-variant)' }}>{t.layer} · {t.priority}</div>
                </div>
                {!readOnly && (
                  <select value={t.status} onClick={(e) => e.stopPropagation()} onChange={(e) => onUpdateStatus(t.id, e.target.value as TaskStatus)} style={{ background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', borderRadius: 8, padding: '6px 10px', fontSize: 12.5 }}>
                    {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {activeTask && (
        <div className="dv-modal-backdrop" onClick={() => setActiveTask(null)}>
          <div className="dv-modal" style={{ width: 'min(640px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>{activeTask.title}</h3>
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <span className="dv-pill">{activeTask.layer}</span>
                  <span className="dv-pill">{activeTask.priority}</span>
                </div>
              </div>
              <button className="dv-btn dv-btn-ghost" onClick={() => setActiveTask(null)}><X size={16} /></button>
            </div>
            <p style={{ fontSize: 14, color: 'var(--cd-on-surface-variant)', marginTop: 12 }}>{activeTask.description}</p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
              <strong style={{ fontSize: 13.5 }}>Prompt Siap-Paste</strong>
              <button className="dv-btn dv-btn-primary" style={{ minHeight: 38 }} onClick={() => copyPrompt(activeTask.prompt)}>
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Tersalin!' : 'Copy Prompt'}
              </button>
            </div>
            <pre style={{ background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', borderRadius: 12, padding: 14, fontSize: 12.5, whiteSpace: 'pre-wrap', marginTop: 8 }}>{activeTask.prompt}</pre>
            {!readOnly && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                {COLUMNS.map((c) => (
                  <button key={c.status} className={`dv-btn ${activeTask.status === c.status ? 'dv-btn-primary' : ''}`} style={{ minHeight: 36, fontSize: 12.5 }} onClick={() => { onUpdateStatus(activeTask.id, c.status); setActiveTask({ ...activeTask, status: c.status }); }}>
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
