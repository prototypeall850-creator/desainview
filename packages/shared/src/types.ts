export type PlanStatus = 'draft' | 'active' | 'completed';
export type TaskLayer = 'frontend' | 'backend' | 'fullstack' | 'infra';
export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'failed';
export type ViewportKind = 'desktop' | 'mobile';

export interface TechStack {
  frontend: string;
  backend: string;
  database: string;
  deployment: string;
}

export interface StarterTemplate {
  id: string;
  slug: string;
  name: string;
  description: string;
  tier: 'free' | 'paid';
  latestVersion: string;
  displayStack: string[];
  techStack: TechStack;
  includes: string[];
}

export interface Plan {
  id: string;
  userId: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  idea: string;
  language: string;
  techStack: TechStack;
  extras: string[];
  questionAnswers: {
    questions: Array<{ question: string; options: string[] }>;
    answers: Record<string, string>;
  };
  chatSummary: string | null;
  chatSummaryUpToPosition: number;
  prdSummary: string | null;
  prdSummaryVersion: number | null;
  syncState: Record<string, unknown>;
  step: number;
  status: PlanStatus;
  cycle: number;
  designFirst: boolean;
  agentContextMode: string;
  promptCopied: boolean;
  starterTemplate: StarterTemplate | null;
  hasDesainProject: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlanDocument {
  id: string;
  planId: string;
  docType: 'prd' | 'wiki' | 'summary';
  version: number;
  contentMd: string;
  summary: string | null;
  createdBy: 'agent' | 'user';
  changeNote: string | null;
  createdAt: string;
}

export interface ChatMessagePart {
  type: string;
  text?: string;
  id?: string;
  toolCallId?: string;
  state?: 'input-available' | 'output-available';
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  planId: string;
  position: number;
  role: 'user' | 'assistant' | 'system';
  parts: ChatMessagePart[];
  metadata: {
    streaming?: boolean;
    model?: string;
    agentRun?: {
      finishReason: string;
      forcedFinalAnswer: boolean;
      lastToolName: string | null;
      maxToolSteps: number;
      stepCount: number;
      terminationReason: string;
      textOutputChars: number;
      toolCallCount: number;
    };
    usage?: {
      cachedInputTokens: number;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      costUsd: number;
      durationMs: number;
      mirageToolCalls: number;
      toolCalls: number;
    };
  };
  createdAt: string;
}

export interface Feature {
  id: string;
  planId: string;
  parentId: string | null;
  icon: string;
  name: string;
  summary: string;
  spec: string;
  phase: number;
  source: 'ai' | 'user' | 'reconcile';
  status: 'todo' | 'in_progress' | 'done';
  isDraft: boolean;
  position: number;
  priority: TaskPriority;
}

export interface Task {
  id: string;
  planId: string;
  featureId: string | null;
  title: string;
  description: string;
  prompt: string;
  layer: TaskLayer;
  priority: TaskPriority;
  status: TaskStatus;
  pasted: boolean;
  position: number;
  log: Array<{ at: string; message: string; source: string }>;
}

export interface PlanOutline {
  plan: {
    id: string;
    title: string;
    status: PlanStatus;
    step: number;
    cycle: number;
    workspaceId: string;
    promptCopied: boolean;
  };
  stage: 'questions' | 'prd' | 'roadmap' | 'tasks' | 'design';
  canUseTasks: boolean;
  prd: { version: number; updatedAt: string; headingCount: number } | null;
  prdChangedSince: number | null;
  roadmap: { featureCount: number; subFeatureCount: number; phaseCount: number } | null;
  build: { state: string; taskCount: number };
  tasks: { total: number; done: number; inProgress: number; failed: number } | null;
  currentPhase: number | null;
}

export type DesignTokenType =
  | 'color'
  | 'fontFamily'
  | 'fontSize'
  | 'fontWeight'
  | 'lineHeight'
  | 'spacing'
  | 'radius'
  | 'breakpoint'
  | 'container';

export interface DesignToken {
  name: string;
  type: DesignTokenType;
  value: string;
}

export interface DesignTemplate {
  id: string;
  name: string;
  pageCount: number;
  palette: string[];
  isFree: boolean;
  usable: boolean;
  usageCount: number;
  viewportWidth: number;
  viewportHeight: number;
  publishedBy: { name: string; admin: boolean };
  category: string;
}

export interface DesignSystemPreset {
  id: string;
  name: string;
  description: string;
  palette: string[];
  primaryColor: string;
  canvasColor: string;
  surfaceColor: string;
  textColor: string;
  fontFamily: string;
}

export interface DesignReference {
  id: string;
  title: string;
  description: string;
  category: string;
  industry: string;
  scope: 'page' | 'component';
  pageTypes: string[];
  tags: string[];
  previewWidth: number;
  previewHeight: number;
}

export interface ProposedPage {
  id: string;
  name: string;
  route: string;
  viewport: { width: number; height: number };
  purpose: string;
  composition: string;
  primaryInteraction: string;
  selected: boolean;
  pageType: string;
  referenceIds: string[];
}

export interface DesignProposal {
  projectName: string;
  message: string;
  templateIds: string[];
  industry: string;
  pages: ProposedPage[];
}

export interface DesignPageSummary {
  id: string;
  name: string;
  route: string;
  viewportWidth: number;
  viewportHeight: number;
  html?: string;
}

export interface DesignRunActivity {
  label: string;
  status: 'running' | 'completed' | 'warning';
  at: string;
}

export interface DesignRun {
  id: string;
  kind: 'generate' | 'revise';
  status: 'running' | 'completed' | 'failed';
  pages: Array<{
    id: string;
    name: string;
    route: string;
    state: 'waiting' | 'generating' | 'done';
    purpose?: string;
  }>;
  reservedCredits: number;
  spentCredits: number | null;
  error: string | null;
  reply: string | null;
  activity: DesignRunActivity[];
  closing: { key: string; text: string } | null;
  createdAt: string;
  completedAt: string | null;
}

export interface DesignChatItem {
  key: string;
  ord: number;
  after: number;
  item: {
    kind: 'agent' | 'starter' | 'user' | 'revision';
    text?: string;
    credits?: number;
    runId?: string;
  };
}

export interface PublishedSite {
  slug: string;
  status: 'live' | 'offline';
  url: string;
  inGallery: boolean;
  offlineReason: string | null;
  publishedAt: string | null;
  publishedRevision: string;
}

export interface PublishInfo {
  canPublish: boolean;
  blockedReason: string | null;
  currentRevision: string;
  rootDomain: string;
  trialEndsAt: string | null;
  suggestedSlug: string;
  canShareInGallery: boolean;
  galleryUrl: string;
  site: PublishedSite | null;
}

export interface DesignSSEEvent {
  cursor?: string;
  id?: string;
  revision: string;
  pages?: Record<string, unknown>;
  events?: unknown[];
  activity?: {
    id: string;
    phase: 'generating' | 'revising' | 'reviewing';
    status: 'running' | 'completed' | 'failed';
    source: string;
    label?: string;
    updatedAt: string;
  };
}

export interface AiModelInfo {
  id: string;
  slug: string;
  name: string;
  vendor: string;
  kind: 'text' | 'image';
  contextLength: number;
  inputPerMTok: number;
  outputPerMTok: number;
  supportsImages: boolean;
  tier: 'Bawaan' | 'Gratis' | 'Hemat' | 'Standar' | 'Mahal' | 'Paling mahal';
  blurb: string;
}

export interface AndalSkill {
  slug: string;
  name: string;
  icon: string;
  sortOrder: number;
  usesCanvas: boolean;
  description: string;
  placeholderExisting: string;
  placeholderNew: string;
}
