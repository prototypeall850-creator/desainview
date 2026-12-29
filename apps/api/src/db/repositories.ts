import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  DesignChatItem,
  DesignPageSummary,
  DesignProposal,
  DesignRun,
  DesignToken,
  Feature,
  Plan,
  PlanDocument,
  PlanOutline,
  PublishedSite,
  StarterTemplate,
  Task,
  TaskStatus,
} from '@desainview/shared';
import { getDb, LOCAL_USER_ID, LOCAL_WORKSPACE_ID, type DbClientLike } from './client.js';

function asJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function asIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val ?? new Date().toISOString());
}

export class PlanRepository {
  constructor(private db: DbClientLike = getDb()) {}

  private mapPlan(row: Record<string, unknown>): Plan {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      workspaceId: String(row.workspace_id),
      workspaceName: String(row.workspace_name),
      title: String(row.title),
      idea: String(row.idea),
      language: String(row.language),
      techStack: asJson(row.tech_stack_json, {
        frontend: 'react-vite',
        backend: 'hono',
        database: 'postgresql',
        deployment: 'docker',
      }),
      extras: asJson(row.extras_json, []),
      questionAnswers: asJson(row.question_answers_json, { questions: [], answers: {} }),
      chatSummary: (row.chat_summary as string | null) ?? null,
      chatSummaryUpToPosition: Number(row.chat_summary_up_to_position || 0),
      prdSummary: (row.prd_summary as string | null) ?? null,
      prdSummaryVersion: row.prd_summary_version == null ? null : Number(row.prd_summary_version),
      syncState: asJson(row.sync_state_json, {}),
      step: Number(row.step || 1),
      status: (row.status as Plan['status']) || 'draft',
      cycle: Number(row.cycle || 1),
      designFirst: Boolean(row.design_first),
      agentContextMode: String(row.agent_context_mode || 'mirage'),
      promptCopied: Boolean(row.prompt_copied),
      starterTemplate: asJson<StarterTemplate | null>(row.starter_template_json, null),
      hasDesainProject: Boolean(row.has_desain_project),
      createdAt: asIso(row.created_at),
      updatedAt: asIso(row.updated_at),
    };
  }

  async listPlans() {
    const plansRes = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM plans ORDER BY updated_at DESC`
    );
    const prdsRes = await this.db.query<{ plan_id: string }>(
      `SELECT DISTINCT plan_id FROM plan_documents WHERE doc_type = 'prd'`
    );
    const tasksRes = await this.db.query<{ plan_id: string }>(
      `SELECT DISTINCT plan_id FROM tasks`
    );
    const prdSet = new Set(prdsRes.rows.map((r) => String(r.plan_id)));
    const taskSet = new Set(tasksRes.rows.map((r) => String(r.plan_id)));

    return plansRes.rows.map((row) => {
      const plan = this.mapPlan(row);
      return {
        id: plan.id,
        title: plan.title,
        idea: plan.idea,
        status: plan.status,
        step: plan.step,
        cycle: plan.cycle,
        workspaceId: plan.workspaceId,
        workspaceName: plan.workspaceName,
        hasDesign: plan.hasDesainProject,
        hasPrd: prdSet.has(plan.id),
        hasTaskStage: taskSet.has(plan.id),
        hasWiki: false,
        canCreatePlan: true,
        startsInWorkspace: plan.designFirst,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      };
    });
  }

  async getPlan(id: string): Promise<Plan | null> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM plans WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapPlan(res.rows[0]) : null;
  }

  async createPlan(input: {
    title: string;
    idea: string;
    designFirst?: boolean;
    starterTemplate?: StarterTemplate | null;
  }): Promise<Plan> {
    const id = randomUUID();
    const techStack = input.starterTemplate?.techStack ?? {
      frontend: 'react-vite',
      backend: 'hono',
      database: 'postgresql',
      deployment: 'docker',
    };
    const res = await this.db.query<Record<string, unknown>>(
      `INSERT INTO plans (
        id, user_id, workspace_id, workspace_name, title, idea, language,
        tech_stack_json, design_first, starter_template_json, step, status
      ) VALUES ($1, $2, $3, 'DesainView', $4, $5, 'id', $6::jsonb, $7, $8::jsonb, $9, 'draft')
      RETURNING *`,
      [
        id,
        LOCAL_USER_ID,
        LOCAL_WORKSPACE_ID,
        input.title,
        input.idea,
        JSON.stringify(techStack),
        Boolean(input.designFirst),
        input.starterTemplate ? JSON.stringify(input.starterTemplate) : null,
        input.designFirst ? 2 : 1,
      ]
    );
    return this.mapPlan(res.rows[0]);
  }

  async updatePlan(
    id: string,
    patch: Partial<{
      title: string;
      step: number;
      status: Plan['status'];
      promptCopied: boolean;
      hasDesainProject: boolean;
      starterTemplate: StarterTemplate | null;
      questionAnswers: Plan['questionAnswers'];
      chatSummary: string | null;
      chatSummaryUpToPosition: number;
      prdSummary: string | null;
      prdSummaryVersion: number | null;
      syncState: Record<string, unknown>;
    }>
  ): Promise<Plan | null> {
    const existing = await this.getPlan(id);
    if (!existing) return null;
    const nextTpl = patch.starterTemplate !== undefined ? patch.starterTemplate : existing.starterTemplate;
    const res = await this.db.query<Record<string, unknown>>(
      `UPDATE plans SET
        title = $1,
        step = $2,
        status = $3,
        prompt_copied = $4,
        has_desain_project = $5,
        starter_template_json = $6::jsonb,
        tech_stack_json = $7::jsonb,
        question_answers_json = $8::jsonb,
        chat_summary = $9,
        chat_summary_up_to_position = $10,
        prd_summary = $11,
        prd_summary_version = $12,
        sync_state_json = $13::jsonb,
        updated_at = now()
       WHERE id = $14
       RETURNING *`,
      [
        patch.title ?? existing.title,
        patch.step ?? existing.step,
        patch.status ?? existing.status,
        patch.promptCopied ?? existing.promptCopied,
        patch.hasDesainProject ?? existing.hasDesainProject,
        nextTpl ? JSON.stringify(nextTpl) : null,
        JSON.stringify(patch.starterTemplate?.techStack ?? existing.techStack),
        JSON.stringify(patch.questionAnswers ?? existing.questionAnswers),
        patch.chatSummary !== undefined ? patch.chatSummary : existing.chatSummary,
        patch.chatSummaryUpToPosition ?? existing.chatSummaryUpToPosition,
        patch.prdSummary !== undefined ? patch.prdSummary : existing.prdSummary,
        patch.prdSummaryVersion !== undefined ? patch.prdSummaryVersion : existing.prdSummaryVersion,
        JSON.stringify(patch.syncState ?? existing.syncState),
        id,
      ]
    );
    return res.rows[0] ? this.mapPlan(res.rows[0]) : null;
  }

  async getMessages(planId: string): Promise<ChatMessage[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM plan_chat_messages WHERE plan_id = $1 ORDER BY position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      position: Number(r.position),
      role: r.role as ChatMessage['role'],
      parts: asJson(r.parts_json, []),
      metadata: asJson(r.metadata_json, {}),
      createdAt: asIso(r.created_at),
    }));
  }

  async appendMessage(
    planId: string,
    msg: Omit<ChatMessage, 'position' | 'createdAt' | 'planId'>
  ): Promise<ChatMessage> {
    const maxRes = await this.db.query<{ max_pos: string | number }>(
      `SELECT COALESCE(MAX(position), 0) AS max_pos FROM plan_chat_messages WHERE plan_id = $1`,
      [planId]
    );
    const pos = Number(maxRes.rows[0]?.max_pos || 0) + 1;
    const res = await this.db.query<Record<string, unknown>>(
      `INSERT INTO plan_chat_messages (id, plan_id, position, role, parts_json, metadata_json)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
       RETURNING created_at`,
      [msg.id, planId, pos, msg.role, JSON.stringify(msg.parts), JSON.stringify(msg.metadata)]
    );
    await this.db.query(`UPDATE plans SET updated_at = now() WHERE id = $1`, [planId]);
    return { ...msg, planId, position: pos, createdAt: asIso(res.rows[0]?.created_at) };
  }

  async getDocuments(planId: string): Promise<PlanDocument[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM plan_documents WHERE plan_id = $1 ORDER BY version DESC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      docType: (r.doc_type as PlanDocument['docType']) || 'prd',
      version: Number(r.version),
      contentMd: String(r.content_md),
      summary: (r.summary as string | null) ?? null,
      createdBy: (r.created_by as 'agent' | 'user') || 'agent',
      changeNote: (r.change_note as string | null) ?? null,
      createdAt: asIso(r.created_at),
    }));
  }

  async savePrdVersion(
    planId: string,
    contentMd: string,
    createdBy: 'agent' | 'user',
    changeNote: string | null = null
  ): Promise<PlanDocument> {
    const maxRes = await this.db.query<{ max_ver: string | number }>(
      `SELECT COALESCE(MAX(version), 0) AS max_ver FROM plan_documents WHERE plan_id = $1 AND doc_type = 'prd'`,
      [planId]
    );
    const version = Number(maxRes.rows[0]?.max_ver || 0) + 1;
    const id = randomUUID();
    const summary = contentMd.slice(0, 240).replace(/\s+/g, ' ').trim();
    const res = await this.db.query<Record<string, unknown>>(
      `INSERT INTO plan_documents (id, plan_id, doc_type, version, content_md, summary, created_by, change_note)
       VALUES ($1, $2, 'prd', $3, $4, $5, $6, $7)
       RETURNING created_at`,
      [id, planId, version, contentMd, summary, createdBy, changeNote]
    );
    await this.updatePlan(planId, { prdSummary: summary, prdSummaryVersion: version, status: 'active' });
    return {
      id,
      planId,
      docType: 'prd',
      version,
      contentMd,
      summary,
      createdBy,
      changeNote,
      createdAt: asIso(res.rows[0]?.created_at),
    };
  }

  async getFeatures(planId: string): Promise<Feature[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM features WHERE plan_id = $1 ORDER BY phase ASC, position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      parentId: (r.parent_id as string | null) ?? null,
      icon: String(r.icon),
      name: String(r.name),
      summary: String(r.summary),
      spec: String(r.spec),
      phase: Number(r.phase),
      source: (r.source as Feature['source']) || 'ai',
      status: (r.status as Feature['status']) || 'todo',
      isDraft: Boolean(r.is_draft),
      position: Number(r.position),
      priority: (r.priority as Feature['priority']) || 'medium',
    }));
  }

  async replaceFeatures(planId: string, items: Omit<Feature, 'planId'>[]): Promise<Feature[]> {
    await this.db.query(`DELETE FROM features WHERE plan_id = $1`, [planId]);
    const roots = items.filter((i) => !i.parentId);
    const kids = items.filter((i) => Boolean(i.parentId));
    for (const f of [...roots, ...kids]) {
      await this.db.query(
        `INSERT INTO features (id, plan_id, parent_id, icon, name, summary, spec, phase, source, status, is_draft, position, priority)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [f.id, planId, f.parentId, f.icon, f.name, f.summary, f.spec, f.phase, f.source, f.status, f.isDraft, f.position, f.priority]
      );
    }
    return this.getFeatures(planId);
  }

  async upsertFeature(planId: string, f: Omit<Feature, 'planId'>) {
    await this.db.query(
      `INSERT INTO features (id, plan_id, parent_id, icon, name, summary, spec, phase, source, status, is_draft, position, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (id) DO UPDATE SET
         name=EXCLUDED.name, summary=EXCLUDED.summary, spec=EXCLUDED.spec,
         phase=EXCLUDED.phase, source=EXCLUDED.source, status=EXCLUDED.status,
         priority=EXCLUDED.priority, position=EXCLUDED.position`,
      [f.id, planId, f.parentId, f.icon, f.name, f.summary, f.spec, f.phase, f.source, f.status, f.isDraft, f.position, f.priority]
    );
  }

  async deleteFeature(id: string) {
    await this.db.query(`DELETE FROM features WHERE id = $1`, [id]);
  }

  async getTasks(planId: string): Promise<Task[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM tasks WHERE plan_id = $1 ORDER BY position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      featureId: (r.feature_id as string | null) ?? null,
      title: String(r.title),
      description: String(r.description),
      prompt: String(r.prompt),
      layer: (r.layer as Task['layer']) || 'frontend',
      priority: (r.priority as Task['priority']) || 'medium',
      status: (r.status as TaskStatus) || 'todo',
      pasted: Boolean(r.pasted),
      position: Number(r.position),
      log: asJson(r.log_json, []),
    }));
  }

  async replaceTasks(planId: string, items: Omit<Task, 'planId'>[]): Promise<Task[]> {
    await this.db.query(`DELETE FROM tasks WHERE plan_id = $1`, [planId]);
    for (const t of items) {
      await this.insertTask(planId, t);
    }
    return this.getTasks(planId);
  }

  async insertTask(planId: string, t: Omit<Task, 'planId'>) {
    await this.db.query(
      `INSERT INTO tasks (id, plan_id, feature_id, title, description, prompt, layer, priority, status, pasted, position, log_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
      [t.id, planId, t.featureId, t.title, t.description, t.prompt, t.layer, t.priority, t.status, t.pasted, t.position, JSON.stringify(t.log ?? [])]
    );
  }

  async deleteTask(planId: string, taskId: string) {
    await this.db.query(`DELETE FROM tasks WHERE plan_id = $1 AND id = $2`, [planId, taskId]);
  }

  async updateTask(
    planId: string,
    taskId: string,
    patch: Partial<Pick<Task, 'status' | 'priority' | 'pasted' | 'title'>> & { logMessage?: string }
  ): Promise<Task | null> {
    const existing = (await this.getTasks(planId)).find((t) => t.id === taskId);
    if (!existing) return null;
    const nextLog = patch.logMessage
      ? [...existing.log, { at: new Date().toISOString(), message: patch.logMessage, source: 'user' }]
      : existing.log;
    await this.db.query(
      `UPDATE tasks SET status = $1, priority = $2, pasted = $3, title = $4, log_json = $5::jsonb WHERE id = $6 AND plan_id = $7`,
      [patch.status ?? existing.status, patch.priority ?? existing.priority, patch.pasted ?? existing.pasted, patch.title ?? existing.title, JSON.stringify(nextLog), taskId, planId]
    );
    return (await this.getTasks(planId)).find((t) => t.id === taskId) ?? null;
  }

  async bulkUpdateTasks(planId: string, taskIds: string[], status: TaskStatus): Promise<number> {
    let count = 0;
    for (const id of taskIds) {
      const info = await this.db.query(`UPDATE tasks SET status = $1 WHERE id = $2 AND plan_id = $3`, [status, id, planId]);
      count += Number(info.rowCount || 0);
    }
    return count;
  }

  async getOutline(planId: string): Promise<PlanOutline | null> {
    const plan = await this.getPlan(planId);
    if (!plan) return null;
    const docs = (await this.getDocuments(planId)).filter((d) => d.docType === 'prd');
    const latestPrd = docs[0] ?? null;
    const features = await this.getFeatures(planId);
    const tasks = await this.getTasks(planId);
    const rootFeatures = features.filter((f) => !f.parentId);
    const subFeatures = features.filter((f) => Boolean(f.parentId));
    const phases = new Set(rootFeatures.map((f) => f.phase));

    let stage: PlanOutline['stage'] = 'questions';
    if (plan.designFirst && !latestPrd) stage = 'design';
    else if (tasks.length > 0) stage = 'tasks';
    else if (features.length > 0) stage = 'roadmap';
    else if (latestPrd) stage = 'prd';

    return {
      plan: { id: plan.id, title: plan.title, status: plan.status, step: plan.step, cycle: plan.cycle, workspaceId: plan.workspaceId, promptCopied: plan.promptCopied },
      stage,
      canUseTasks: features.length > 0,
      prd: latestPrd ? { version: latestPrd.version, updatedAt: latestPrd.createdAt, headingCount: (latestPrd.contentMd.match(/^#{1,3}\s+/gm) || []).length } : null,
      prdChangedSince: null,
      roadmap: features.length > 0 ? { featureCount: rootFeatures.length, subFeatureCount: subFeatures.length, phaseCount: phases.size } : null,
      build: { state: tasks.length > 0 ? 'ready' : 'pending', taskCount: tasks.length },
      tasks: tasks.length > 0 ? { total: tasks.length, done: tasks.filter((t) => t.status === 'done').length, inProgress: tasks.filter((t) => t.status === 'in_progress').length, failed: tasks.filter((t) => t.status === 'failed').length } : null,
      currentPhase: phases.size > 0 ? Math.min(...phases) : null,
    };
  }
}

export class DesignRepository {
  constructor(private db: DbClientLike = getDb()) {}

  async getCreditBalance(userId = LOCAL_USER_ID): Promise<number> {
    const res = await this.db.query<{ balance: string | number }>(
      `SELECT COALESCE(SUM(amount), 0) AS balance FROM credit_ledger WHERE user_id = $1`,
      [userId]
    );
    return Math.round(Number(res.rows[0]?.balance || 0) * 100) / 100;
  }

  async addLedgerEntry(entry: {
    userId?: string;
    bucket: string;
    entryType: 'grant' | 'reserve' | 'settle' | 'refund';
    amount: number;
    refType: string;
    refId: string;
    idempotencyKey?: string;
  }) {
    const idem = entry.idempotencyKey ?? `${entry.refType}:${entry.refId}:${entry.entryType}`;
    await this.db.query(
      `INSERT INTO credit_ledger (id, user_id, bucket, entry_type, amount, ref_type, ref_id, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [randomUUID(), entry.userId ?? LOCAL_USER_ID, entry.bucket, entry.entryType, Math.round(entry.amount * 100) / 100, entry.refType, entry.refId, idem]
    );
  }

  async getProject(planId: string) {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM design_projects WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      planId: String(row.plan_id),
      revision: String(row.revision),
      runtime: String(row.runtime),
      presetId: (row.preset_id as string | null) ?? null,
      templateId: (row.template_id as string | null) ?? null,
      viewport: (row.viewport as 'desktop' | 'mobile') || 'desktop',
      proposal: asJson<DesignProposal | null>(row.proposal_json, null),
      rememberedDecisions: asJson<Array<{ reason: string; text: string }>>(row.remembered_decisions_json, []),
      updatedAt: asIso(row.updated_at),
    };
  }

  async upsertProject(data: {
    planId: string;
    revision: string;
    presetId?: string | null;
    templateId?: string | null;
    viewport?: 'desktop' | 'mobile';
    proposal?: DesignProposal | null;
    rememberedDecisions?: Array<{ reason: string; text: string }>;
  }) {
    const existing = await this.getProject(data.planId);
    await this.db.query(
      `INSERT INTO design_projects (plan_id, revision, runtime, preset_id, template_id, viewport, proposal_json, remembered_decisions_json, updated_at)
       VALUES ($1, $2, 'react-jsx@1', $3, $4, $5, $6::jsonb, $7::jsonb, now())
       ON CONFLICT (plan_id) DO UPDATE SET
         revision=EXCLUDED.revision, preset_id=EXCLUDED.preset_id, template_id=EXCLUDED.template_id,
         viewport=EXCLUDED.viewport, proposal_json=EXCLUDED.proposal_json,
         remembered_decisions_json=EXCLUDED.remembered_decisions_json, updated_at=now()`,
      [
        data.planId,
        data.revision,
        data.presetId !== undefined ? data.presetId : existing?.presetId ?? null,
        data.templateId !== undefined ? data.templateId : existing?.templateId ?? null,
        data.viewport ?? existing?.viewport ?? 'desktop',
        JSON.stringify(data.proposal !== undefined ? data.proposal : existing?.proposal ?? null),
        JSON.stringify(data.rememberedDecisions ?? existing?.rememberedDecisions ?? []),
      ]
    );
    await this.db.query(`UPDATE plans SET has_desain_project = true, updated_at = now() WHERE id = $1`, [data.planId]);
    return (await this.getProject(data.planId))!;
  }

  async getSystem(planId: string): Promise<{ revision: string; presetId: string | null; tokens: DesignToken[] } | null> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM design_systems WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      revision: String(row.revision),
      presetId: (row.preset_id as string | null) ?? null,
      tokens: asJson<DesignToken[]>(row.tokens_json, []),
    };
  }

  async saveSystem(planId: string, revision: string, presetId: string | null, tokens: DesignToken[]) {
    await this.db.query(
      `INSERT INTO design_systems (plan_id, revision, preset_id, tokens_json, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, now())
       ON CONFLICT (plan_id) DO UPDATE SET
         revision=EXCLUDED.revision, preset_id=EXCLUDED.preset_id, tokens_json=EXCLUDED.tokens_json, updated_at=now()`,
      [planId, revision, presetId, JSON.stringify(tokens)]
    );
    await this.db.query(`UPDATE design_projects SET revision = $1, preset_id = $2, updated_at = now() WHERE plan_id = $3`, [revision, presetId, planId]);
  }

  async getPages(planId: string): Promise<Array<DesignPageSummary & { sourceJsx: string; cssText: string; layoutKey: string | null; html: string }>> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM design_pages WHERE plan_id = $1 ORDER BY position ASC`, [planId]);
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      route: String(r.route),
      viewportWidth: Number(r.viewport_width),
      viewportHeight: Number(r.viewport_height),
      layoutKey: (r.layout_key as string | null) ?? null,
      sourceJsx: String(r.source_jsx),
      cssText: String(r.css_text),
      html: String(r.html_srcdoc),
    }));
  }

  async savePage(
    planId: string,
    page: { id: string; name: string; route: string; viewportWidth: number; viewportHeight: number; layoutKey: string | null; sourceJsx: string; cssText: string; html: string; position: number }
  ) {
    await this.db.query(
      `INSERT INTO design_pages (id, plan_id, name, route, viewport_width, viewport_height, layout_key, source_jsx, css_text, html_srcdoc, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (plan_id, id) DO UPDATE SET
         name=EXCLUDED.name, route=EXCLUDED.route, viewport_width=EXCLUDED.viewport_width,
         viewport_height=EXCLUDED.viewport_height, layout_key=EXCLUDED.layout_key,
         source_jsx=EXCLUDED.source_jsx, css_text=EXCLUDED.css_text, html_srcdoc=EXCLUDED.html_srcdoc, position=EXCLUDED.position`,
      [page.id, planId, page.name, page.route, page.viewportWidth, page.viewportHeight, page.layoutKey, page.sourceJsx, page.cssText, page.html, page.position]
    );
  }

  async getModules(planId: string): Promise<Array<{ id: string; kind: string; sourceJsx: string; cssText: string }>> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM design_modules WHERE plan_id = $1`, [planId]);
    return res.rows.map((r) => ({ id: String(r.id), kind: String(r.kind), sourceJsx: String(r.source_jsx), cssText: String(r.css_text) }));
  }

  async saveModule(planId: string, mod: { id: string; kind: 'layout' | 'component'; sourceJsx: string; cssText: string }) {
    await this.db.query(
      `INSERT INTO design_modules (id, plan_id, kind, source_jsx, css_text)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (plan_id, id) DO UPDATE SET kind=EXCLUDED.kind, source_jsx=EXCLUDED.source_jsx, css_text=EXCLUDED.css_text`,
      [mod.id, planId, mod.kind, mod.sourceJsx, mod.cssText]
    );
  }

  async createRun(planId: string, run: Omit<DesignRun, 'createdAt' | 'completedAt'>): Promise<DesignRun> {
    const res = await this.db.query<{ created_at: unknown }>(
      `INSERT INTO design_runs (id, plan_id, kind, status, pages_json, activity_json, reply, closing_json, error, reserved_credits, spent_credits)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10, $11)
       RETURNING created_at`,
      [run.id, planId, run.kind, run.status, JSON.stringify(run.pages), JSON.stringify(run.activity), run.reply, run.closing ? JSON.stringify(run.closing) : null, run.error, run.reservedCredits, run.spentCredits]
    );
    return { ...run, createdAt: asIso(res.rows[0]?.created_at), completedAt: null };
  }

  async updateRun(id: string, patch: Partial<DesignRun>) {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM design_runs WHERE id = $1`, [id]);
    const row = res.rows[0];
    if (!row) return;
    await this.db.query(
      `UPDATE design_runs SET status=$1, pages_json=$2::jsonb, activity_json=$3::jsonb, reply=$4, closing_json=$5::jsonb, error=$6, spent_credits=$7, completed_at=$8 WHERE id=$9`,
      [
        patch.status ?? String(row.status),
        JSON.stringify(patch.pages ?? asJson(row.pages_json, [])),
        JSON.stringify(patch.activity ?? asJson(row.activity_json, [])),
        patch.reply !== undefined ? patch.reply : ((row.reply as string | null) ?? null),
        patch.closing !== undefined ? (patch.closing ? JSON.stringify(patch.closing) : null) : row.closing_json ? JSON.stringify(asJson(row.closing_json, null)) : null,
        patch.error !== undefined ? patch.error : ((row.error as string | null) ?? null),
        patch.spentCredits !== undefined ? patch.spentCredits : row.spent_credits == null ? null : Number(row.spent_credits),
        patch.completedAt !== undefined ? patch.completedAt : row.completed_at ? asIso(row.completed_at) : null,
        id,
      ]
    );
  }

  async getLatestRun(planId: string): Promise<DesignRun | null> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM design_runs WHERE plan_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [planId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      kind: row.kind as DesignRun['kind'],
      status: row.status as DesignRun['status'],
      pages: asJson(row.pages_json, []),
      activity: asJson(row.activity_json, []),
      reply: (row.reply as string | null) ?? null,
      closing: asJson(row.closing_json, null),
      error: (row.error as string | null) ?? null,
      reservedCredits: Number(row.reserved_credits),
      spentCredits: row.spent_credits == null ? null : Number(row.spent_credits),
      createdAt: asIso(row.created_at),
      completedAt: row.completed_at ? asIso(row.completed_at) : null,
    };
  }

  async getChatItems(planId: string): Promise<DesignChatItem[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM design_chat_items WHERE plan_id = $1 ORDER BY ord ASC`,
      [planId]
    );
    return res.rows.map((r) => ({ key: String(r.item_key), ord: Number(r.ord), after: Number(r.after_pos), item: asJson(r.payload_json, { kind: 'agent' as const }) }));
  }

  async appendChatItem(planId: string, item: DesignChatItem['item']): Promise<DesignChatItem> {
    const maxRes = await this.db.query<{ max_ord: string | number }>(
      `SELECT COALESCE(MAX(ord), 0) AS max_ord FROM design_chat_items WHERE plan_id = $1`,
      [planId]
    );
    const ord = Number(maxRes.rows[0]?.max_ord || 0) + 1;
    const key = randomUUID();
    await this.db.query(
      `INSERT INTO design_chat_items (item_key, plan_id, ord, after_pos, payload_json) VALUES ($1, $2, $3, 1, $4::jsonb)`,
      [key, planId, ord, JSON.stringify(item)]
    );
    return { key, ord, after: 1, item };
  }

  async getPublish(planId: string, baseUrl: string): Promise<PublishedSite | null> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM published_sites WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    const slug = String(row.slug);
    return {
      slug,
      status: (row.status as 'live' | 'offline') || 'offline',
      url: `${baseUrl}/published/${slug}`,
      inGallery: Boolean(row.in_gallery),
      offlineReason: (row.offline_reason as string | null) ?? null,
      publishedAt: row.published_at ? asIso(row.published_at) : null,
      publishedRevision: String(row.published_revision),
    };
  }

  async getPublishedBySlug(slug: string): Promise<{ planId: string; site: Record<string, unknown> } | null> {
    const res = await this.db.query<Record<string, unknown>>(`SELECT * FROM published_sites WHERE slug = $1`, [slug]);
    const row = res.rows[0];
    if (!row) return null;
    return { planId: String(row.plan_id), site: row };
  }

  async upsertPublish(
    planId: string,
    data: { slug: string; status: 'live' | 'offline'; inGallery: boolean; publishedRevision: string; offlineReason?: string | null; trialEndsAt?: string | null }
  ) {
    await this.db.query(
      `INSERT INTO published_sites (plan_id, slug, status, offline_reason, in_gallery, published_revision, trial_ends_at, published_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (plan_id) DO UPDATE SET
         slug=EXCLUDED.slug, status=EXCLUDED.status, offline_reason=EXCLUDED.offline_reason,
         in_gallery=EXCLUDED.in_gallery, published_revision=EXCLUDED.published_revision,
         trial_ends_at=EXCLUDED.trial_ends_at,
         published_at=CASE WHEN EXCLUDED.status='live' THEN EXCLUDED.published_at ELSE published_sites.published_at END,
         updated_at=now()`,
      [planId, data.slug, data.status, data.offlineReason ?? null, data.inGallery, data.publishedRevision, data.trialEndsAt ?? null, data.status === 'live' ? new Date().toISOString() : null]
    );
  }

  async listGallerySites(baseUrl: string) {
    const res = await this.db.query<{ slug: string; title: string }>(
      `SELECT ps.slug, p.title FROM published_sites ps JOIN plans p ON p.id = ps.plan_id
       WHERE ps.status = 'live' AND ps.in_gallery = true ORDER BY ps.published_at DESC LIMIT 12`
    );
    return res.rows.map((r) => ({ author: 'DesainView', name: r.title, slug: r.slug, url: `${baseUrl}/published/${r.slug}`, thumbnailUrl: null }));
  }

  async recordEvent(planId: string, eventName: string, payload: Record<string, unknown>): Promise<number> {
    const res = await this.db.query<{ id: string | number }>(
      `INSERT INTO design_events (plan_id, event_name, payload_json) VALUES ($1, $2, $3::jsonb) RETURNING id`,
      [planId, eventName, JSON.stringify(payload)]
    );
    return Number(res.rows[0]?.id || 0);
  }

  async getLatestEventId(planId: string): Promise<number> {
    const res = await this.db.query<{ max_id: string | number }>(
      `SELECT COALESCE(MAX(id), 0) AS max_id FROM design_events WHERE plan_id = $1`,
      [planId]
    );
    return Number(res.rows[0]?.max_id || 0);
  }

  async getEventsAfter(planId: string, lastId: number): Promise<Array<{ id: number; event: string; data: Record<string, unknown> }>> {
    const res = await this.db.query<{ id: string | number; event_name: string; payload_json: unknown }>(
      `SELECT id, event_name, payload_json FROM design_events WHERE plan_id = $1 AND id > $2 ORDER BY id ASC`,
      [planId, lastId]
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      event: String(r.event_name),
      data: { ...asJson<Record<string, unknown>>(r.payload_json, {}), id: String(r.id) },
    }));
  }
}
