import type {
  AiModelInfo,
  AndalSkill,
  ChatMessage,
  DesignChatItem,
  DesignProposal,
  DesignRun,
  DesignSystemPreset,
  DesignTemplate,
  DesignToken,
  Feature,
  Plan,
  PlanDocument,
  PlanOutline,
  PublishInfo,
  StarterTemplate,
  Task,
  TaskStatus,
} from '@desainview/shared';

const ACCESS_KEY_STORAGE = 'desainview_access_key';

export function getStoredAccessKey() {
  return localStorage.getItem(ACCESS_KEY_STORAGE) || '';
}
export function setStoredAccessKey(key: string) {
  if (key) localStorage.setItem(ACCESS_KEY_STORAGE, key);
  else localStorage.removeItem(ACCESS_KEY_STORAGE);
}

function authHeaders(): Record<string, string> {
  const key = getStoredAccessKey();
  return key ? { 'x-access-key': key } : {};
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string; code?: string };
    const e = new Error(err.error || `HTTP ${res.status}`) as Error & { code?: string; status?: number };
    e.code = err.code;
    e.status = res.status;
    throw e;
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    json<{ ok: boolean; database: string; aiConfigured: boolean; aiModel: string; aiDesignModel: string; accessGate: boolean }>(
      '/api/health'
    ),
  unlock: (key: string) => json<{ ok: boolean }>('/api/auth/unlock', { method: 'POST', body: JSON.stringify({ key }) }),
  getModels: () => json<{ models: AiModelInfo[] }>('/api/andal/models'),
  getSkills: () => json<{ skills: AndalSkill[] }>('/api/andal/skills'),
  getStarterTemplates: () => json<{ templates: StarterTemplate[] }>('/api/templates'),
  getDesignAccess: () => json<{ freeCredits: number; credits: { allowance: number; remaining: number } }>('/api/design/access'),
  getDesignCatalog: () => json<{ templates: DesignTemplate[]; systems: DesignSystemPreset[] }>('/api/design/catalog'),
  listPlans: () =>
    json<{ plans: Array<{ id: string; title: string; idea: string; status: string; hasDesign: boolean; hasPrd: boolean; hasTaskStage: boolean; updatedAt: string }> }>(
      '/api/plan/list'
    ),
  createPlan: (payload: { idea: string; designFirst?: boolean; viewport?: 'desktop' | 'mobile'; templateId?: string | null; designSystemId?: string | null; model?: string; webSearch?: boolean }) =>
    json<{ planId: string }>('/api/plan/create', { method: 'POST', body: JSON.stringify(payload) }),
  getPlanBundle: (id: string) =>
    json<{ plan: Plan; documents: PlanDocument[]; chatMessages: ChatMessage[]; features: Feature[]; tasks: Task[] }>(`/api/plan/${id}`),
  getOutline: (id: string) => json<{ outline: PlanOutline }>(`/api/plan/${id}/outline`),
  generatePrd: (planId: string) => json<{ document: PlanDocument; outline: PlanOutline }>('/api/plan/generate', { method: 'POST', body: JSON.stringify({ planId }) }),
  savePrd: (planId: string, contentMd: string, changeNote: string) =>
    json<{ document: PlanDocument; outline: PlanOutline }>(`/api/plan/${planId}/prd`, { method: 'PUT', body: JSON.stringify({ contentMd, changeNote, createdBy: 'user' }) }),
  generateRoadmap: (planId: string) =>
    json<{ features: Feature[]; outline: PlanOutline }>('/api/plan/roadmap/generate', { method: 'POST', body: JSON.stringify({ planId }) }),
  generateTasks: (planId: string) =>
    json<{ tasks: Task[]; outline: PlanOutline }>('/api/plan/tasks/generate', { method: 'POST', body: JSON.stringify({ planId }) }),
  reconcile: (planId: string) =>
    json<{ reconcile: { featureOps: Array<{ op: string; summary: string }>; taskOps: Array<{ op: string; summary: string }> }; features: Feature[]; tasks: Task[]; outline: PlanOutline }>(
      `/api/plan/${planId}/reconcile`,
      { method: 'POST' }
    ),
  updateTask: (planId: string, taskId: string, patch: { status?: TaskStatus; pasted?: boolean }) =>
    json<{ task: Task; outline: PlanOutline }>(`/api/plan/${planId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  bulkUpdateTasks: (planId: string, taskIds: string[], status: TaskStatus) =>
    json<{ updated: number; outline: PlanOutline }>(`/api/plan/${planId}/tasks/bulk`, { method: 'PATCH', body: JSON.stringify({ taskIds, status }) }),
  getDesignProject: (planId: string) =>
    json<{
      project: {
        revision: string;
        runtime: string;
        presetId: string | null;
        proposal: DesignProposal | null;
        pages: Array<{ id: string; name: string; route: string; viewportWidth: number; viewportHeight: number; html: string }>;
        modules: Array<{ id: string; kind: string }>;
      } | null;
    }>(`/api/plan/${planId}/design/project`),
  createDesignProposal: (planId: string, opts?: { viewport?: 'desktop' | 'mobile'; presetId?: string | null }) =>
    json<{ proposal: DesignProposal }>(`/api/plan/${planId}/design/proposal`, { method: 'POST', body: JSON.stringify(opts ?? {}) }),
  getDesignChat: (planId: string) => json<{ items: DesignChatItem[] }>(`/api/plan/${planId}/design/chat`),
  sendDesignRevision: (planId: string, text: string, pageIds?: string[]) =>
    json<{ ok: boolean; run: DesignRun }>(`/api/plan/${planId}/design/chat`, { method: 'POST', body: JSON.stringify({ text, pageIds }) }),
  startDesignRun: (planId: string, pageIds: string[]) =>
    json<{ run: DesignRun }>(`/api/plan/${planId}/design/runs`, { method: 'POST', body: JSON.stringify({ pageIds, kind: 'generate' }) }),
  getDesignSystem: (planId: string) =>
    json<{ system: { revision: string; presetId: string | null; tokens: DesignToken[] } }>(`/api/plan/${planId}/design/system`),
  patchDesignSystem: (planId: string, tokens: DesignToken[], presetId?: string | null) =>
    json<{ system: { revision: string; presetId: string | null; tokens: DesignToken[] } }>(`/api/plan/${planId}/design/system`, { method: 'PATCH', body: JSON.stringify({ tokens, presetId }) }),
  getPublish: (planId: string) => json<{ publish: PublishInfo }>(`/api/plan/${planId}/design/publish`),
  checkPublishSlug: (planId: string, slug: string) =>
    json<{ slug: string; available: boolean; reason: string }>(`/api/plan/${planId}/design/publish/check?slug=${encodeURIComponent(slug)}`),
  publishSite: (planId: string, slug: string, inGallery: boolean) =>
    json<{ publish: PublishInfo }>(`/api/plan/${planId}/design/publish`, { method: 'POST', body: JSON.stringify({ slug, inGallery }) }),
  unpublishSite: (planId: string) => json<{ publish: PublishInfo }>(`/api/plan/${planId}/design/publish`, { method: 'DELETE' }),
  getPublicShare: (slug: string) =>
    json<{ snapshot: { version: number; plan: Plan; chat: ChatMessage[]; documents: PlanDocument[]; features: Feature[]; tasks: Task[] } }>(`/api/public/share/${slug}`),
};

export async function streamPlanChat(
  payload: { planId: string; message: string; model?: string; answers?: Record<string, string>; starterTemplateSlug?: string },
  onEvent: (event: Record<string, unknown>) => void
) {
  const res = await fetch('/api/plan/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string };
    throw new Error(err.error || `Stream error HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(5).trim()));
      } catch {
        // skip
      }
    }
  }
}
