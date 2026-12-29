import { useEffect, useState } from 'react';
import { CheckSquare, FileText, GitBranch, LayoutGrid } from 'lucide-react';
import type { ChatMessage, Feature, Plan, PlanDocument, Task } from '@desainview/shared';
import { api } from '../lib/api';
import { Header } from '../components/Header';
import { ChatPanel } from '../components/chat/ChatPanel';
import { SummaryTab } from '../components/workspace/SummaryTab';
import { PrdTab } from '../components/workspace/PrdTab';
import { RoadmapTab } from '../components/workspace/RoadmapTab';
import { TaskTab } from '../components/workspace/TaskTab';

export function PublicSharePage({ slug, aiConfigured, aiModel, onHome, onForked }: { slug: string; aiConfigured: boolean; aiModel: string; onHome: () => void; onForked: (planId: string) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [docs, setDocs] = useState<PlanDocument[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [mobilePane, setMobilePane] = useState<'chat' | 'doc'>('doc');
  const [tab, setTab] = useState<'summary' | 'prd' | 'roadmap' | 'tasks'>('summary');

  useEffect(() => {
    api.getPublicShare(slug).then((r) => {
      setPlan(r.snapshot.plan); setChat(r.snapshot.chat); setDocs(r.snapshot.documents); setFeatures(r.snapshot.features); setTasks(r.snapshot.tasks);
    }).catch(() => {});
  }, [slug]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cd-surface)', display: 'flex', flexDirection: 'column' }}>
      <Header aiConfigured={aiConfigured} aiModel={aiModel} credits={null} onHome={onHome} rightSlot={plan ? <button className="dv-btn dv-btn-primary" style={{ minHeight: 36 }} onClick={async () => { const { planId } = await api.createPlan({ idea: plan.idea }); onForked(planId); }}>Salin ke Proyek</button> : null} />
      <div className="dv-mobile-switch">
        <button className={`dv-btn ${mobilePane === 'chat' ? 'dv-btn-primary' : ''}`} style={{ flex: 1 }} onClick={() => setMobilePane('chat')}>Chat</button>
        <button className={`dv-btn ${mobilePane === 'doc' ? 'dv-btn-primary' : ''}`} style={{ flex: 1 }} onClick={() => setMobilePane('doc')}>Dokumen</button>
      </div>
      <div className="dv-workspace">
        <div className={mobilePane === 'chat' ? '' : 'dv-hide-mobile'} style={{ height: '100%', minHeight: 0 }}>
          <ChatPanel messages={chat} streamingText="" streamingReasoning="" isStreaming={false} hasPrd isGeneratingPipeline={false} readOnly onSendMessage={() => {}} onSubmitAnswers={() => {}} onGeneratePrd={() => {}} />
        </div>
        <section className={mobilePane === 'doc' ? '' : 'dv-hide-mobile'} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%' }}>
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--cd-hairline)', background: 'var(--cd-surface-card)' }}>
            <div className="cd-segmented" style={{ height: 42, padding: 3 }}>
              {[{ id: 'summary', label: 'Ringkasan', icon: LayoutGrid }, { id: 'prd', label: 'PRD', icon: FileText }, { id: 'roadmap', label: 'Roadmap', icon: GitBranch }, { id: 'tasks', label: `Task (${tasks.length})`, icon: CheckSquare }].map((t) => {
                const Icon = t.icon;
                return <button key={t.id} style={{ height: 34, padding: '0 14px', fontSize: 13 }} data-active={tab === t.id} onClick={() => setTab(t.id as never)}><Icon size={14} /> {t.label}</button>;
              })}
            </div>
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {tab === 'summary' && <SummaryTab prd={docs[0] ?? null} features={features} tasks={tasks} pageCount={0} onNavigate={(next) => setTab(next === 'design' ? 'summary' : next)} />}
            {tab === 'prd' && <PrdTab planId={slug} documents={docs} readOnly busy={false} onGenerate={() => {}} onSave={() => {}} onReconcile={() => {}} />}
            {tab === 'roadmap' && <RoadmapTab features={features} hasPrd readOnly busy={false} onGenerate={() => {}} />}
            {tab === 'tasks' && <TaskTab features={features} tasks={tasks} hasRoadmap readOnly busy={false} onGenerate={() => {}} onUpdateStatus={() => {}} onBulkStatus={() => {}} />}
          </div>
        </section>
      </div>
    </div>
  );
}
