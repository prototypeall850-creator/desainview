import { CheckSquare, FileText, GitBranch, Palette } from 'lucide-react';
import type { Feature, PlanDocument, Task } from '@desainview/shared';

export function SummaryTab({
  prd,
  features,
  tasks,
  pageCount,
  onNavigate,
}: {
  prd: PlanDocument | null;
  features: Feature[];
  tasks: Task[];
  pageCount: number;
  onNavigate: (tab: 'prd' | 'roadmap' | 'tasks' | 'design') => void;
}) {
  const rootFeatures = features.filter((f) => !f.parentId);
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const todoCount = tasks.filter((t) => t.status === 'todo').length;
  const inProgCount = tasks.filter((t) => t.status === 'in_progress').length;

  return (
    <div style={{ padding: 24, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 20 }}>
      <button className="cd-tray-card" onClick={() => onNavigate('roadmap')} style={{ textAlign: 'left', cursor: 'pointer' }}>
        <div className="cd-tray-face with-wash">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>
              <GitBranch size={17} style={{ color: 'var(--cd-primary)' }} /> Roadmap
            </strong>
            <span className="dv-pill cd-tabular">{rootFeatures.length} fitur</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ flex: 1, padding: 10, borderRadius: 12, background: 'var(--cd-surface-tray)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>1 Perencanaan</div>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>{prd ? 'Selesai' : 'Menunggu'}</div>
            </div>
            <div style={{ flex: 1, padding: 10, borderRadius: 12, background: 'var(--cd-surface-tray)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>2 Prototipe</div>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>{pageCount > 0 ? `${pageCount} hal` : 'Opsional'}</div>
            </div>
            <div style={{ flex: 1, padding: 10, borderRadius: 12, background: 'var(--cd-surface-tray)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>3 Task</div>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }} className="cd-tabular">{tasks.length}</div>
            </div>
          </div>
        </div>
      </button>

      <button className="cd-tray-card" onClick={() => onNavigate('design')} style={{ textAlign: 'left', cursor: 'pointer' }}>
        <div className="cd-tray-face with-wash">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>
              <Palette size={17} style={{ color: 'var(--cd-primary)' }} /> Desain
            </strong>
            <span className="dv-pill cd-tabular">{pageCount} halaman</span>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--cd-on-surface-variant)', lineHeight: 1.55 }}>
            {pageCount > 0
              ? 'Kanvas interaktif react-jsx@1 aktif dengan live token editor (54 token) & Play Prototype.'
              : 'Belum ada halaman desain. Klik untuk membuat proposal halaman otomatis dengan live AI.'}
          </p>
        </div>
      </button>

      <button className="cd-tray-card" onClick={() => onNavigate('prd')} style={{ textAlign: 'left', cursor: 'pointer' }}>
        <div className="cd-tray-face">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>
              <FileText size={17} style={{ color: 'var(--cd-primary)' }} /> PRD
            </strong>
            <span className="dv-pill">{prd ? `Versi ${prd.version}` : 'Kosong'}</span>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--cd-on-surface-variant)', lineHeight: 1.55 }}>
            {prd ? prd.contentMd.slice(0, 200) + '...' : 'Mulai obrolan atau klik Generate PRD.'}
          </p>
        </div>
      </button>

      <button className="cd-tray-card" onClick={() => onNavigate('tasks')} style={{ textAlign: 'left', cursor: 'pointer' }}>
        <div className="cd-tray-face">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>
              <CheckSquare size={17} style={{ color: 'var(--cd-primary)' }} /> Task
            </strong>
            <span className="dv-pill dv-pill-success cd-tabular">{doneCount}/{tasks.length} selesai</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ flex: 1, padding: 12, borderRadius: 12, background: 'var(--cd-surface-tray)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>Belum mulai</div>
              <div className="cd-tabular" style={{ fontSize: 22, fontWeight: 600, marginTop: 2 }}>{todoCount}</div>
            </div>
            <div style={{ flex: 1, padding: 12, borderRadius: 12, background: 'var(--cd-tint)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-primary)' }}>Dikerjakan</div>
              <div className="cd-tabular" style={{ fontSize: 22, fontWeight: 600, color: 'var(--cd-primary)', marginTop: 2 }}>{inProgCount}</div>
            </div>
            <div style={{ flex: 1, padding: 12, borderRadius: 12, background: 'var(--cd-success-container)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cd-success)' }}>Selesai</div>
              <div className="cd-tabular" style={{ fontSize: 22, fontWeight: 600, color: 'var(--cd-success)', marginTop: 2 }}>{doneCount}</div>
            </div>
          </div>
        </div>
      </button>
    </div>
  );
}
