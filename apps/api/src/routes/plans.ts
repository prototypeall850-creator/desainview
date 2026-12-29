import { randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import {
  bulkUpdateTasksSchema,
  chatRequestSchema,
  createPlanSchema,
  patchPlanSchema,
  updatePrdSchema,
  updateTaskSchema,
} from '@desainview/shared';
import { PlanRepository } from '../db/repositories.js';
import { createAiStreamResponse } from '../ai/stream-v1.js';
import { AiNotConfiguredError, requireAiConfig, streamOpenAiCompatible } from '../ai/provider.js';
import {
  generateQuickQuestions,
  runStage1PrdGenerate,
  runStage2And3Roadmap,
  runStage4Tasks,
  runStage5And6Reconcile,
  runStage7ChatSummary,
} from '../ai/pipeline.js';
import { STARTER_TEMPLATES } from '../design/catalog-data.js';
import { slugify } from '../design/compiler.js';
import { buildPrdBundleZip } from '../design/zip-exporter.js';

export const planRoutes = new Hono();

function aiErrorResponse(c: Context, err: unknown) {
  if (err instanceof AiNotConfiguredError) {
    return c.json({ error: err.message, code: err.code }, 503);
  }
  return c.json({ error: err instanceof Error ? err.message : 'Terjadi kesalahan server AI.' }, 502);
}

planRoutes.get('/list', async (c) => {
  const repo = new PlanRepository();
  return c.json({ plans: await repo.listPlans() });
});

planRoutes.post('/create', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createPlanSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

  const repo = new PlanRepository();
  const title =
    parsed.data.title ??
    (parsed.data.idea
      .replace(/^(buatkan|bikin|buat)\s+(aplikasi|website|web|sistem)?\s*/i, '')
      .split(/[.,\n]/)[0]
      .trim()
      .slice(0, 48) ||
      'Proyek Baru');

  const tpl = parsed.data.templateId
    ? STARTER_TEMPLATES.find((t) => t.id === parsed.data.templateId || t.slug === parsed.data.templateId) ?? null
    : null;

  const plan = await repo.createPlan({
    title,
    idea: parsed.data.idea,
    designFirst: parsed.data.designFirst,
    starterTemplate: tpl,
  });

  if (!parsed.data.designFirst) {
    await repo.appendMessage(plan.id, {
      id: randomUUID(),
      role: 'user',
      parts: [{ type: 'text', text: parsed.data.idea }],
      metadata: {},
    });
  }

  return c.json({ planId: plan.id });
});

planRoutes.get('/:id', async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param('id');
  const plan = await repo.getPlan(id);
  if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  return c.json({
    plan,
    documents: await repo.getDocuments(id),
    chatMessages: await repo.getMessages(id),
    features: await repo.getFeatures(id),
    tasks: await repo.getTasks(id),
    attachments: [],
  });
});

planRoutes.patch('/:id', async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = patchPlanSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

  const tpl =
    parsed.data.starterTemplateSlug !== undefined
      ? parsed.data.starterTemplateSlug
        ? STARTER_TEMPLATES.find((t) => t.slug === parsed.data.starterTemplateSlug) ?? null
        : null
      : undefined;

  const updated = await repo.updatePlan(id, {
    title: parsed.data.title,
    step: parsed.data.step,
    promptCopied: parsed.data.promptCopied,
    questionAnswers: parsed.data.questionAnswers,
    starterTemplate: tpl,
  });
  if (!updated) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  return c.json({ ok: true, plan: updated });
});

planRoutes.get('/:id/outline', async (c) => {
  const repo = new PlanRepository();
  const outline = await repo.getOutline(c.req.param('id'));
  if (!outline) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  return c.json({ outline });
});

/** Live AI Streaming Chat (Vercel AI SDK UI Message Stream v1 — NO mock fallback!) */
planRoutes.post('/chat', async (c) => {
  try {
    requireAiConfig();
  } catch (err) {
    return aiErrorResponse(c, err);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

  const repo = new PlanRepository();
  const plan = await repo.getPlan(parsed.data.planId);
  if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);

  const existingMsgs = await repo.getMessages(plan.id);
  const alreadyAsked = existingMsgs.some((m) => m.parts.some((p) => p.type === 'tool-ask_quick_questions'));
  const alreadyOffered = existingMsgs.some((m) => m.parts.some((p) => p.type === 'tool-offer_prd'));

  const lastMsg = existingMsgs[existingMsgs.length - 1];
  if (!(lastMsg?.role === 'user' && lastMsg.parts[0]?.text === parsed.data.message)) {
    await repo.appendMessage(plan.id, {
      id: randomUUID(),
      role: 'user',
      parts: [{ type: 'text', text: parsed.data.message }],
      metadata: {},
    });
  }

  if (parsed.data.answers) {
    await repo.updatePlan(plan.id, {
      questionAnswers: {
        questions: plan.questionAnswers.questions,
        answers: { ...plan.questionAnswers.answers, ...parsed.data.answers },
      },
      starterTemplate: parsed.data.starterTemplateSlug
        ? STARTER_TEMPLATES.find((t) => t.slug === parsed.data.starterTemplateSlug) ?? plan.starterTemplate
        : plan.starterTemplate,
    });
  }

  const assistantMsgId = `msg_${randomUUID().slice(0, 16)}`;
  const toolCallId = `call_${randomUUID().slice(0, 20)}`;
  const startedAt = Date.now();

  return createAiStreamResponse(async (emit) => {
    emit({ type: 'start', messageId: assistantMsgId });
    emit({ type: 'start-step' });

    const parts: Array<Record<string, unknown>> = [];
    let lastToolName: string | null = null;
    let modelUsed = 'live';
    let costUsd = 0;

    if (!alreadyAsked && !parsed.data.answers) {
      const { data, result } = await generateQuickQuestions(plan);
      modelUsed = result.model;
      costUsd = result.costUsd;

      emit({ type: 'text-start', id: 'text-0' });
      emit({ type: 'text-delta', id: 'text-0', delta: data.intro });
      emit({ type: 'text-end', id: 'text-0' });
      parts.push({ type: 'text', id: 'text-0', text: data.intro });

      const toolInput = {
        questions: data.questions.slice(0, 3),
        template: {
          reason: data.templateReason || 'Rekomendasi starter untuk mempercepat pengembangan',
          recommended: 'desainview-starter',
          options: STARTER_TEMPLATES.filter((t) => t.tier === 'free').map((t) => ({
            slug: t.slug,
            title: t.name,
            blurb: t.description,
            includes: t.includes,
          })),
        },
      };
      const toolOutput = { ok: true, shown: true, templateStep: true };
      emit({ type: 'tool-input-available', toolCallId, toolName: 'ask_quick_questions', input: toolInput });
      emit({ type: 'tool-output-available', toolCallId, toolName: 'ask_quick_questions', output: toolOutput });
      parts.push({ type: 'tool-ask_quick_questions', toolCallId, state: 'output-available', input: toolInput, output: toolOutput });
      lastToolName = 'ask_quick_questions';
      await repo.updatePlan(plan.id, { step: 2, questionAnswers: { questions: toolInput.questions, answers: plan.questionAnswers.answers } });
    } else if (!alreadyOffered && parsed.data.answers) {
      const history = [
        { role: 'system' as const, content: `Kamu adalah Senior Product Manager DesainView untuk proyek "${plan.title}". Ringkas jawaban user secara ramah dalam 2–3 kalimat bahasa Indonesia, lalu tawarkan untuk membuat PRD lengkap.` },
        { role: 'user' as const, content: `Ide: ${plan.idea}\nJawaban: ${JSON.stringify(parsed.data.answers)}` },
      ];
      emit({ type: 'text-start', id: 'text-0' });
      const res = await streamOpenAiCompatible(history, { model: parsed.data.model }, (delta) => {
        if (delta.reasoning) emit({ type: 'reasoning-delta', id: 'reasoning-0', delta: delta.reasoning });
        if (delta.text) emit({ type: 'text-delta', id: 'text-0', delta: delta.text });
      });
      emit({ type: 'text-end', id: 'text-0' });
      modelUsed = res.model;
      costUsd = res.costUsd;
      parts.push({ type: 'text', id: 'text-0', text: res.text });

      const toolInput = { reason: 'Jawaban klarifikasi sudah lengkap. Siap menulis PRD 7 bagian, Roadmap, dan Task.' };
      const toolOutput = { ok: true };
      emit({ type: 'tool-input-available', toolCallId, toolName: 'offer_prd', input: toolInput });
      emit({ type: 'tool-output-available', toolCallId, toolName: 'offer_prd', output: toolOutput });
      parts.push({ type: 'tool-offer_prd', toolCallId, state: 'output-available', input: toolInput, output: toolOutput });
      lastToolName = 'offer_prd';
    } else {
      const allMsgs = await repo.getMessages(plan.id);
      const llmMsgs = [
        { role: 'system' as const, content: `Kamu adalah asisten produk & arsitek teknis DesainView untuk proyek "${plan.title}".${plan.chatSummary ? `\nRingkasan sebelumnya: ${plan.chatSummary}` : ''}` },
        ...allMsgs.slice(-10).map((m) => ({
          role: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: m.parts.find((p) => p.type === 'text')?.text ?? '',
        })),
      ];
      emit({ type: 'text-start', id: 'text-0' });
      const res = await streamOpenAiCompatible(llmMsgs, { model: parsed.data.model }, (delta) => {
        if (delta.reasoning) emit({ type: 'reasoning-delta', id: 'reasoning-0', delta: delta.reasoning });
        if (delta.text) emit({ type: 'text-delta', id: 'text-0', delta: delta.text });
      });
      emit({ type: 'text-end', id: 'text-0' });
      modelUsed = res.model;
      costUsd = res.costUsd;
      parts.push({ type: 'text', id: 'text-0', text: res.text });
    }

    const durationMs = Date.now() - startedAt;
    const textOutputChars = parts.filter((p) => p.type === 'text').reduce((acc, p) => acc + String(p.text || '').length, 0);
    const metadata = {
      streaming: false,
      model: modelUsed,
      agentRun: {
        finishReason: 'stop',
        forcedFinalAnswer: false,
        lastToolName,
        maxToolSteps: 6,
        stepCount: lastToolName ? 2 : 1,
        terminationReason: 'completed',
        textOutputChars,
        toolCallCount: lastToolName ? 1 : 0,
      },
      usage: {
        cachedInputTokens: 0,
        inputTokens: Math.ceil(plan.idea.length / 4) + 120,
        outputTokens: Math.ceil(textOutputChars / 4) + 40,
        totalTokens: Math.ceil(textOutputChars / 4) + 200,
        costUsd,
        durationMs,
        mirageToolCalls: 0,
        toolCalls: lastToolName ? 1 : 0,
      },
    };

    await repo.appendMessage(plan.id, { id: assistantMsgId, role: 'assistant', parts: parts as never, metadata });

    const updatedMsgs = await repo.getMessages(plan.id);
    if (updatedMsgs.length >= 6 && updatedMsgs.length % 4 === 0) {
      const summary = await runStage7ChatSummary(
        updatedMsgs.map((m) => ({ role: m.role, text: m.parts.find((p) => p.type === 'text')?.text ?? '' }))
      ).catch(() => null);
      if (summary) await repo.updatePlan(plan.id, { chatSummary: summary, chatSummaryUpToPosition: updatedMsgs.length });
    }

    emit({ type: 'finish-step' });
    emit({ type: 'finish', messageMetadata: metadata });
  });
});

planRoutes.post('/generate', async (c) => {
  try {
    const { planId } = (await c.req.json().catch(() => ({}))) as { planId?: string };
    if (!planId) return c.json({ error: 'planId wajib diisi.' }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);

    const { contentMd, model } = await runStage1PrdGenerate(plan);
    const doc = await repo.savePrdVersion(plan.id, contentMd, 'agent', `Generated by ${model}`);
    await repo.updatePlan(plan.id, { step: 3 });
    return c.json({ document: doc, outline: await repo.getOutline(plan.id) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

const handleUpdatePrd = async (c: Context) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updatePrdSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const id = c.req.param('id')!;
  if (!(await repo.getPlan(id))) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  const doc = await repo.savePrdVersion(id, parsed.data.contentMd, parsed.data.createdBy, parsed.data.changeNote ?? 'Perubahan manual');
  return c.json({ document: doc, outline: await repo.getOutline(id) });
};
planRoutes.put('/:id/prd', handleUpdatePrd);
planRoutes.patch('/:id/prd', handleUpdatePrd);

planRoutes.post('/roadmap/generate', async (c) => {
  try {
    const { planId } = (await c.req.json().catch(() => ({}))) as { planId?: string };
    if (!planId) return c.json({ error: 'planId wajib diisi.' }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
    const latestPrd = (await repo.getDocuments(planId)).find((d) => d.docType === 'prd');
    if (!latestPrd) return c.json({ error: 'Buat PRD terlebih dahulu.' }, 400);

    const generated = await runStage2And3Roadmap(plan, latestPrd.contentMd);
    const features = await repo.replaceFeatures(planId, generated);
    return c.json({ features, outline: await repo.getOutline(planId) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

planRoutes.post('/tasks/generate', async (c) => {
  try {
    const { planId } = (await c.req.json().catch(() => ({}))) as { planId?: string };
    if (!planId) return c.json({ error: 'planId wajib diisi.' }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
    const features = await repo.getFeatures(planId);
    if (features.length === 0) return c.json({ error: 'Buat Roadmap terlebih dahulu.' }, 400);

    const generated = await runStage4Tasks(plan, features);
    const tasks = await repo.replaceTasks(planId, generated);
    await repo.updatePlan(planId, { step: 4 });
    return c.json({ tasks, outline: await repo.getOutline(planId) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

const handleReconcile = async (c: Context) => {
  try {
    const id = c.req.param('id')!;
    const repo = new PlanRepository();
    if (!(await repo.getPlan(id))) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
    const latestPrd = (await repo.getDocuments(id)).find((d) => d.docType === 'prd');
    if (!latestPrd) return c.json({ error: 'PRD belum ada.' }, 400);

    const { result, addedFeatures, removedFeatureIds, addedTasks } = await runStage5And6Reconcile(
      latestPrd.contentMd,
      await repo.getFeatures(id),
      await repo.getTasks(id)
    );
    for (const rid of removedFeatureIds) await repo.deleteFeature(rid);
    for (const f of addedFeatures) await repo.upsertFeature(id, f);
    for (const t of addedTasks) await repo.insertTask(id, t);

    return c.json({
      reconcile: result,
      features: await repo.getFeatures(id),
      tasks: await repo.getTasks(id),
      outline: await repo.getOutline(id),
    });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
};
planRoutes.post('/:id/reconcile', handleReconcile);
planRoutes.post('/:id/prd/reconcile', handleReconcile);

planRoutes.patch('/:id/tasks/bulk', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bulkUpdateTasksSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const updated = await repo.bulkUpdateTasks(c.req.param('id'), parsed.data.taskIds, parsed.data.status);
  return c.json({ updated, outline: await repo.getOutline(c.req.param('id')) });
});

planRoutes.patch('/:id/tasks/:taskId', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const task = await repo.updateTask(c.req.param('id'), c.req.param('taskId'), parsed.data);
  if (!task) return c.json({ error: 'Task tidak ditemukan.' }, 404);
  return c.json({ task, outline: await repo.getOutline(c.req.param('id')) });
});

planRoutes.get('/:id/export/prd.md', async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param('id');
  const plan = await repo.getPlan(id);
  const prd = (await repo.getDocuments(id)).find((d) => d.docType === 'prd');
  if (!plan || !prd) return c.json({ error: 'PRD tidak ditemukan.' }, 404);
  return new Response(prd.contentMd, {
    status: 200,
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'content-disposition': `attachment; filename="${slugify(plan.title)}-prd.md"`,
    },
  });
});

planRoutes.get('/:id/export/bundle.zip', async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param('id');
  const plan = await repo.getPlan(id);
  if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  const prd = (await repo.getDocuments(id)).find((d) => d.docType === 'prd') ?? null;
  const zipBytes = buildPrdBundleZip({
    plan,
    prd,
    features: await repo.getFeatures(id),
    tasks: await repo.getTasks(id),
  });
  return new Response(zipBytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${slugify(plan.title)}-bundle.zip"`,
    },
  });
});
