import { useEffect, useState } from 'react';
import { CheckSquare, FileText, GitBranch, LayoutGrid, Palette } from 'lucide-react';
import type { ChatMessage, Feature, Plan, PlanDocument, Task, TaskStatus } from '@desainview/shared';
import { api, streamPlanChat } from '../lib/api';
import { Header } from '../components/Header';
import { ChatPanel } from '../components/chat/ChatPanel';
import { SummaryTab } from '../components/workspace/SummaryTab';
import { PrdTab } from '../components/workspace/PrdTab';
import { RoadmapTab } from '../components/workspace/RoadmapTab';
import { TaskTab } from '../components/workspace/TaskTab';
import { DesignTab } from '../components/workspace/DesignTab';

type DocTab = 'summary' | 'prd' | 'roadmap' | 'tasks' | 'design';

export function WorkspacePage({
  planId, initialTab, aiConfigured, aiModel, credits, onCreditsChanged, onHome,
}: {
  planId: string; initialTab?: string; aiConfigured: boolean; aiModel: string; credits: number | null;
  onCreditsChanged: () => void; onHome: () => void;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [documents, setDocuments] = useState<PlanDocument[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [activeTab, setActiveTab] = useState<DocTab>((initialTab as DocTab) || 'summary');
  const [mobilePane, setMobilePane] = useState<'chat' | 'doc'>(initialTab ? 'doc' : 'chat');
  const [streamingText, setStreamingText] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [busyPipeline, setBusyPipeline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2800); };

  const refresh = async () => {
    const bundle = await api.getPlanBundle(planId);
    setPlan(bundle.plan);
    setDocuments(bundle.documents);
    setMessages(bundle.chatMessages);
    setFeatures(bundle.features);
    setTasks(bundle.tasks);
    const dp = await api.getDesignProject(planId).catch(() => ({ project: null }));
    setPageCount(dp.project?.pages.length ?? 0);
  };

  useEffect(() => {
    refresh().then(async () => {
      const bundle = await api.getPlanBundle(planId);
      if (!bundle.plan.designFirst && bundle.chatMessages.length === 1 && bundle.chatMessages[0].role === 'user') {
        await sendChat(bundle.chatMessages[0].parts[0]?.text ?? bundle.plan.idea);
      }
    }).catch(() => {});
  }, [planId]);

  const sendChat = async (text: string, answers?: Record<string, string>, templateSlug?: string) => {
    setIsStreaming(true); setStreamingText(''); setStreamingReasoning('');
    try {
      await streamPlanChat({ planId, message: text, answers, starterTemplateSlug: templateSlug }, (ev) => {
        if (ev.type === 'reasoning-delta') setStreamingReasoning((p) => p + String(ev.delta || ''));
        if (ev.type === 'text-delta') setStreamingText((p) => p + String(ev.delta || ''));
      });
      await refresh();
    } catch (e) { showToast(e instanceof Error ? e.message : String(e)); } finally { setIsStreaming(false); setStreamingText(''); setStreamingReasoning(''); }
  };

  const runFullPipeline = async () => {
    setBusyPipeline(true);
    try {
      await api.generatePrd(planId);
      await api.generateRoadmap(planId);
      await api.generateTasks(planId);
      await refresh();
      setActiveTab('prd');
      showToast('PRD + Roadmap + Task selesai dibuat!');
    } catch (e) { showToast(e instanceof Error ? e.message : String(e)); } finally { setBusyPipeline(false); }
  };

  const latestPrd = documents.find((d) => d.docType === 'prd') ?? null;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cd-surface)', display: 'flex', flexDirection: 'column' }}>
      <Header aiConfigured={aiConfigured} aiModel={aiModel} credits={credits} onHome={onHome} rightSlot={plan ? <span className="dv-pill" style={{ height: 32 }}>{plan.title}</span> : null} />

      <div className="dv-mobile-switch">
        <button className={`dv-btn ${mobilePane === 'chat' ? 'dv-btn-primary' : ''}`} style={{ flex: 1 }} onClick={() => setMobilePane('chat')}>Chat</button>
        <button className={`dv-btn ${mobilePane === 'doc' ? 'dv-btn-primary' : ''}`} style={{ flex: 1 }} onClick={() => setMobilePane('doc')}>Dokumen</button>
      </div>

      <div className="dv-workspace">
        <div className={mobilePane === 'chat' ? '' : 'dv-hide-mobile'} style={{ height: '100%', minHeight: 0 }}>
          <ChatPanel
            messages={messages}
            streamingText={streamingText}
            streamingReasoning={streamingReasoning}
            isStreaming={isStreaming}
            hasPrd={Boolean(latestPrd)}
            isGeneratingPipeline={busyPipeline}
            designRevisionMode={activeTab === 'design' && pageCount > 0}
            onSendMessage={(text) => sendChat(text)}
            onSubmitAnswers={(answers, slug) => sendChat('Jawaban klarifikasi dikirim.', answers, slug)}
            onGeneratePrd={runFullPipeline}
            onSendDesignRevision={async (text) => {
              setBusyPipeline(true);
              try { await api.sendDesignRevision(planId, text); showToast('Revisi desain diterapkan!'); onCreditsChanged(); }
              catch (e) { showToast(e instanceof Error ? e.message : String(e)); }
              finally { setBusyPipeline(false); }
            }}
          />
        </div>

        <section className={mobilePane === 'doc' ? '' : 'dv-hide-mobile'} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%' }}>
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--cd-hairline)', background: 'var(--cd-surface-card)', display: 'flex', gap: 6, overflowX: 'auto' }}>
            <div className="cd-segmented" style={{ height: 42, padding: 3 }}>
              {([
                { id: 'summary', label: 'Ringkasan', icon: LayoutGrid },
                { id: 'prd', label: 'PRD', icon: FileText },
                { id: 'roadmap', label: 'Roadmap', icon: GitBranch },
                { id: 'tasks', label: `Task (${tasks.length})`, icon: CheckSquare },
                { id: 'design', label: `Desain (${pageCount})`, icon: Palette },
              ] as Array<{ id: DocTab; label: string; icon: typeof FileText }>).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button key={tab.id} style={{ height: 34, padding: '0 14px', fontSize: 13 }} data-active={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
                    <Icon size={14} /> {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {activeTab === 'summary' && <div style={{ height: '100%', overflowY: 'auto' }}><SummaryTab prd={latestPrd} features={features} tasks={tasks} pageCount={pageCount} onNavigate={setActiveTab} /></div>}
            {activeTab === 'prd' && <PrdTab planId={planId} documents={documents} busy={busyPipeline} onGenerate={runFullPipeline} onSave={async (md, note) => { await api.savePrd(planId, md, note); await refresh(); showToast('Versi PRD baru tersimpan!'); }} onReconcile={async () => { setBusyPipeline(true); try { const res = await api.reconcile(planId); await refresh(); showToast(`Reconcile selesai: +${res.reconcile.featureOps.length} fitur, +${res.reconcile.taskOps.length} task`); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); } finally { setBusyPipeline(false); } }} />}
            {activeTab === 'roadmap' && <RoadmapTab features={features} hasPrd={Boolean(latestPrd)} busy={busyPipeline} onGenerate={async () => { setBusyPipeline(true); try { await api.generateRoadmap(planId); await refresh(); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); } finally { setBusyPipeline(false); } }} />}
            {activeTab === 'tasks' && <TaskTab features={features} tasks={tasks} hasRoadmap={features.length > 0} busy={busyPipeline} onGenerate={async () => { setBusyPipeline(true); try { await api.generateTasks(planId); await refresh(); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); } finally { setBusyPipeline(false); } }} onUpdateStatus={async (taskId, status: TaskStatus) => { await api.updateTask(planId, taskId, { status }); await refresh(); }} onBulkStatus={async (taskIds, status: TaskStatus) => { await api.bulkUpdateTasks(planId, taskIds, status); await refresh(); }} />}
            {activeTab === 'design' && <DesignTab planId={planId} onCreditsChanged={() => { onCreditsChanged(); refresh().catch(() => {}); }} />}
          </div>
        </section>
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: 22, left: '50%', transform: 'translateX(-50%)', background: 'var(--cd-inverse)', color: '#fff', padding: '10px 18px', borderRadius: 999, fontSize: 13, fontWeight: 500, boxShadow: '0 14px 32px -10px var(--cd-shadow)', zIndex: 90 }}>
          {toast}
        </div>
      )}
    </div>
  );
}
