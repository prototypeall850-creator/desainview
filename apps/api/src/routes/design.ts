import { randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import {
  applyTokenDeltas,
  DEFAULT_DESIGN_TOKENS,
  designChatPostSchema,
  patchDesignSystemSchema,
  publishSiteSchema,
  renderTokensCss,
  startDesignRunSchema,
  type DesignToken,
} from '@desainview/shared';
import { DesignRepository, PlanRepository } from '../db/repositories.js';
import { getConfig } from '../env.js';
import { DESIGN_REFERENCES, DESIGN_SYSTEM_PRESETS, DESIGN_TEMPLATES } from '../design/catalog-data.js';
import { buildLayoutModuleJsx, buildPageModuleJsx, computeRevisionHash, slugify } from '../design/compiler.js';
import { createDesignStreamResponse, emitDesignEvent } from '../design/event-bus.js';
import { buildDesignZip } from '../design/zip-exporter.js';
import { AiNotConfiguredError } from '../ai/provider.js';
import { generateLiveDesignProposal, generateLivePageHtml } from '../ai/pipeline.js';

export const designCatalogRoutes = new Hono();
export const planDesignRoutes = new Hono();

function aiErrorResponse(c: Context, err: unknown) {
  if (err instanceof AiNotConfiguredError) return c.json({ error: err.message, code: err.code }, 503);
  return c.json({ error: err instanceof Error ? err.message : 'Terjadi kesalahan server AI.' }, 502);
}

function seedTokensForPreset(presetId?: string | null): DesignToken[] {
  const preset = DESIGN_SYSTEM_PRESETS.find((p) => p.id === presetId);
  if (!preset) return DEFAULT_DESIGN_TOKENS.map((t) => ({ ...t }));
  return applyTokenDeltas(DEFAULT_DESIGN_TOKENS, [
    { name: '--color-primary', type: 'color', value: preset.primaryColor },
    { name: '--color-focus', type: 'color', value: preset.primaryColor },
    { name: '--color-canvas', type: 'color', value: preset.canvasColor },
    { name: '--color-surface', type: 'color', value: preset.surfaceColor },
    { name: '--color-text', type: 'color', value: preset.textColor },
    { name: '--font-body', type: 'fontFamily', value: preset.fontFamily },
    { name: '--font-display', type: 'fontFamily', value: preset.fontFamily },
  ]);
}

function replaceRootTokensInHtml(html: string, tokens: DesignToken[]): string {
  const css = renderTokensCss(tokens);
  if (/:root\s*\{[\s\S]*?\}/.test(html)) {
    return html.replace(/:root\s*\{[\s\S]*?\}/, css.split('html {')[0].trim());
  }
  return html.replace('</head>', `<style>${css}</style></head>`);
}

// ---------- Catalog Routes (/api/design/*) ----------

designCatalogRoutes.get('/catalog', (c) => c.json({ templates: DESIGN_TEMPLATES, systems: DESIGN_SYSTEM_PRESETS }));
designCatalogRoutes.get('/references', (c) => c.json({ references: DESIGN_REFERENCES }));

designCatalogRoutes.get('/access', async (c) => {
  const repo = new DesignRepository();
  const remaining = await repo.getCreditBalance();
  return c.json({ allowed: true, freePage: true, freeCredits: remaining, credits: { allowance: 500, remaining, expiresAt: null }, offer: null, offers: [] });
});

designCatalogRoutes.get('/gallery', async (c) => {
  const repo = new DesignRepository();
  const cfg = getConfig();
  return c.json({ galleryUrl: `${cfg.publicBaseUrl}/published`, sites: await repo.listGallerySites(cfg.publicBaseUrl) });
});

// ---------- Per-Plan Design Routes (/api/plan/:id/design/*) ----------

planDesignRoutes.get('/:id/design/stream', (c) => {
  return createDesignStreamResponse(c.req.param('id'), c.req.header('last-event-id'), undefined, c.req.raw.signal);
});

planDesignRoutes.post('/:id/design/proposal', async (c) => {
  try {
    const planId = c.req.param('id');
    const planRepo = new PlanRepository();
    const designRepo = new DesignRepository();
    const plan = await planRepo.getPlan(planId);
    if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as { viewport?: 'desktop' | 'mobile'; presetId?: string | null };
    const viewport = body.viewport === 'mobile' ? 'mobile' : 'desktop';
    const proposal = await generateLiveDesignProposal(plan, viewport);
    const tokens = seedTokensForPreset(body.presetId);
    const revision = computeRevisionHash([JSON.stringify(tokens), proposal.projectName, 'proposal']);

    await designRepo.upsertProject({ planId, revision, presetId: body.presetId ?? 'sunlit-ledger', viewport, proposal });
    await designRepo.saveSystem(planId, revision, body.presetId ?? 'sunlit-ledger', tokens);
    await designRepo.addLedgerEntry({ bucket: 'design_free', entryType: 'settle', amount: -1.43, refType: 'design_proposal', refId: planId });
    await designRepo.appendChatItem(planId, { kind: 'agent', text: proposal.message, credits: 1.43 });
    return c.json({ proposal });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

planDesignRoutes.get('/:id/design/chat', async (c) => {
  const repo = new DesignRepository();
  return c.json({ items: await repo.getChatItems(c.req.param('id')) });
});

async function executeDesignRun(
  planId: string,
  input: { pageIds: string[]; kind: 'generate' | 'revise'; instruction?: string }
) {
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const plan = (await planRepo.getPlan(planId))!;
  let project = await designRepo.getProject(planId);
  if (!project) {
    const proposal = await generateLiveDesignProposal(plan, 'desktop');
    const tokens = DEFAULT_DESIGN_TOKENS.map((t) => ({ ...t }));
    const rev = computeRevisionHash([JSON.stringify(tokens), proposal.projectName]);
    project = await designRepo.upsertProject({ planId, revision: rev, presetId: 'sunlit-ledger', proposal });
    await designRepo.saveSystem(planId, rev, 'sunlit-ledger', tokens);
  }

  const system = (await designRepo.getSystem(planId))!;
  const proposalPages = project.proposal?.pages ?? [];
  const targetPages = proposalPages.filter((p) => input.pageIds.includes(p.id));
  const pagesToBuild = targetPages.length > 0 ? targetPages : proposalPages.slice(0, 1);

  const runId = randomUUID();
  const reserved = 100;
  await designRepo.addLedgerEntry({ bucket: 'design_free', entryType: 'reserve', amount: -reserved, refType: 'design_run', refId: runId });

  const activityId = randomUUID();
  const now = () => new Date().toISOString();
  await designRepo.createRun(planId, {
    id: runId,
    kind: input.kind,
    status: 'running',
    pages: pagesToBuild.map((p) => ({ id: p.id, name: p.name, route: p.route, state: 'waiting', purpose: p.purpose })),
    reservedCredits: reserved,
    spentCredits: null,
    error: null,
    reply: null,
    activity: [{ label: 'Membaca proyek & memanggil AI', status: 'running', at: now() }],
    closing: null,
  });

  await emitDesignEvent(
    planId,
    'design.changed',
    { revision: project.revision, pages: {}, activity: { id: activityId, phase: 'generating', status: 'running', source: 'AI', updatedAt: now() } },
    designRepo
  );

  const layoutId = `${slugify(plan.title)}-shell`;
  const layoutMod = buildLayoutModuleJsx(plan.title, pagesToBuild);
  await designRepo.saveModule(planId, { id: layoutId, kind: 'layout', sourceJsx: layoutMod.sourceJsx, cssText: layoutMod.css });

  const tokensCss = renderTokensCss(system.tokens);
  const remembered = project.rememberedDecisions.map((d) => d.text);

  for (let i = 0; i < pagesToBuild.length; i++) {
    const p = pagesToBuild[i];
    const html = await generateLivePageHtml({
      plan,
      page: p,
      tokensCss,
      instruction: input.instruction,
      rememberedDecisions: remembered,
    });
    const mod = buildPageModuleJsx(p, plan.title, input.instruction ? [input.instruction.slice(0, 28)] : []);
    await designRepo.savePage(planId, {
      id: p.id,
      name: p.name,
      route: p.route,
      viewportWidth: p.viewport.width,
      viewportHeight: p.viewport.height,
      layoutKey: layoutId,
      sourceJsx: mod.sourceJsx,
      cssText: mod.css,
      html,
      position: i + 1,
    });
  }

  const newRevision = computeRevisionHash([JSON.stringify(system.tokens), JSON.stringify(pagesToBuild.map((p) => p.id)), input.instruction ?? '', String(Date.now())]);
  await designRepo.saveSystem(planId, newRevision, system.presetId, system.tokens);
  await designRepo.upsertProject({ planId, revision: newRevision });

  const spent = input.kind === 'revise' ? 6.45 : Number((10.5 + pagesToBuild.length * 1.87).toFixed(2));
  await designRepo.addLedgerEntry({ bucket: 'design_free', entryType: 'settle', amount: reserved - spent, refType: 'design_run', refId: runId });

  const closing = {
    key: `run_${runId}`,
    text: input.kind === 'revise' ? `Selesai! Revisi diterapkan ke ${pagesToBuild.length} halaman.` : `Oke, ${pagesToBuild.length} halaman sudah jadi.`,
  };

  await designRepo.updateRun(runId, {
    status: 'completed',
    spentCredits: spent,
    pages: pagesToBuild.map((p) => ({ id: p.id, name: p.name, route: p.route, state: 'done', purpose: p.purpose })),
    activity: [
      { label: 'Membaca proyek', status: 'completed', at: now() },
      { label: 'Menghasilkan kode HTML & token', status: 'completed', at: now() },
      { label: 'Memeriksa hasil akhir', status: 'completed', at: now() },
    ],
    closing,
    completedAt: now(),
  });

  await designRepo.appendChatItem(planId, { kind: input.kind === 'revise' ? 'revision' : 'agent', text: closing.text, credits: spent, runId });
  await emitDesignEvent(planId, 'design.changed', { revision: newRevision, pages: {} }, designRepo);
  await emitDesignEvent(
    planId,
    'design.changed',
    { revision: newRevision, pages: {}, activity: { id: activityId, phase: 'generating', status: 'completed', source: 'AI', updatedAt: now() } },
    designRepo
  );

  return (await designRepo.getLatestRun(planId))!;
}

planDesignRoutes.post('/:id/design/chat', async (c) => {
  try {
    const planId = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = designChatPostSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

    const designRepo = new DesignRepository();
    const project = await designRepo.getProject(planId);
    if (!project) return c.json({ error: 'Proyek desain belum dimulai.' }, 404);

    await designRepo.appendChatItem(planId, { kind: 'user', text: parsed.data.text });
    const pages = await designRepo.getPages(planId);
    const pageIds = parsed.data.pageIds?.length ? parsed.data.pageIds : pages.map((p) => p.id);
    const run = await executeDesignRun(planId, { pageIds: pageIds.length ? pageIds : ['dashboard'], kind: 'revise', instruction: parsed.data.text });

    const decisionText = parsed.data.text.slice(0, 48);
    await designRepo.upsertProject({
      planId,
      revision: (await designRepo.getProject(planId))!.revision,
      rememberedDecisions: [...project.rememberedDecisions, { reason: 'Preferensi revisi user', text: decisionText }],
    });

    return c.json({
      ok: true,
      toolCall: {
        type: 'tool-revise_design',
        input: { instruction: parsed.data.text, pageIds, remember: { decisions: [{ reason: 'Preferensi revisi user', text: decisionText }] } },
        output: { kind: 'revision', ok: true, run },
      },
      run,
    });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

planDesignRoutes.post('/:id/design/runs', async (c) => {
  try {
    const planId = c.req.param('id');
    const planRepo = new PlanRepository();
    if (!(await planRepo.getPlan(planId))) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
    const body = await c.req.json().catch(() => null);
    const parsed = startDesignRunSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);
    const run = await executeDesignRun(planId, parsed.data);
    return c.json({ run }, 201);
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});

planDesignRoutes.get('/:id/design/runs/latest', async (c) => {
  const repo = new DesignRepository();
  return c.json({ run: await repo.getLatestRun(c.req.param('id')) });
});

planDesignRoutes.get('/:id/design/project', async (c) => {
  const planId = c.req.param('id');
  const repo = new DesignRepository();
  const project = await repo.getProject(planId);
  if (!project) return c.json({ project: null });
  const pages = await repo.getPages(planId);
  const modules = await repo.getModules(planId);
  return c.json({
    project: {
      revision: project.revision,
      runtime: project.runtime,
      presetId: project.presetId,
      templateId: project.templateId,
      proposal: project.proposal,
      pages: pages.map((p) => ({ id: p.id, name: p.name, route: p.route, viewportWidth: p.viewportWidth, viewportHeight: p.viewportHeight, html: p.html })),
      modules: modules.map((m) => ({ id: m.id, kind: m.kind })),
    },
  });
});

planDesignRoutes.get('/:id/design/system', async (c) => {
  const planId = c.req.param('id');
  const repo = new DesignRepository();
  const system = await repo.getSystem(planId);
  if (!system) {
    return c.json({ system: { revision: computeRevisionHash([JSON.stringify(DEFAULT_DESIGN_TOKENS)]), presetId: 'sunlit-ledger', tokens: DEFAULT_DESIGN_TOKENS } });
  }
  return c.json({ system });
});

planDesignRoutes.patch('/:id/design/system', async (c) => {
  const planId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = patchDesignSystemSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

  const repo = new DesignRepository();
  const project = await repo.getProject(planId);
  const existing = (await repo.getSystem(planId)) ?? { revision: computeRevisionHash([JSON.stringify(DEFAULT_DESIGN_TOKENS)]), presetId: null, tokens: DEFAULT_DESIGN_TOKENS };
  const oldRev = project?.revision ?? existing.revision;
  const activityId = randomUUID();
  const now = () => new Date().toISOString();

  await emitDesignEvent(planId, 'design.changed', { revision: oldRev, pages: {}, activity: { id: activityId, phase: 'generating', status: 'running', source: 'AI', updatedAt: now() } }, repo);

  const mergedTokens = applyTokenDeltas(existing.tokens, parsed.data.tokens);
  const newRev = computeRevisionHash([JSON.stringify(mergedTokens)]);
  const nextPreset = parsed.data.presetId !== undefined ? parsed.data.presetId : existing.presetId;
  await repo.saveSystem(planId, newRev, nextPreset, mergedTokens);

  const pages = await repo.getPages(planId);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    await repo.savePage(planId, { ...p, html: replaceRootTokensInHtml(p.html, mergedTokens), position: i + 1 });
  }

  await emitDesignEvent(planId, 'design.changed', { revision: newRev, pages: {} }, repo);
  await emitDesignEvent(planId, 'design.changed', { revision: newRev, pages: {}, activity: { id: activityId, phase: 'generating', status: 'completed', source: 'AI', updatedAt: now() } }, repo);

  return c.json({ system: { revision: newRev, presetId: nextPreset, tokens: mergedTokens } });
});

planDesignRoutes.get('/:id/design/publish/check', async (c) => {
  const planId = c.req.param('id');
  const slug = slugify(c.req.query('slug') || '');
  const designRepo = new DesignRepository();
  const existing = await designRepo.getPublishedBySlug(slug);
  const available = slug.length >= 3 && (!existing || existing.planId === planId);
  return c.json({ slug, available, reason: available ? 'Tersedia' : 'Sudah dipakai atau terlalu pendek.' });
});

planDesignRoutes.get('/:id/design/publish', async (c) => {
  const planId = c.req.param('id');
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const plan = await planRepo.getPlan(planId);
  if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  const project = await designRepo.getProject(planId);
  const site = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  return c.json({
    publish: {
      canPublish: Boolean(project && (await designRepo.getPages(planId)).length > 0),
      blockedReason: project ? null : 'Generate minimal 1 halaman desain dulu.',
      currentRevision: project?.revision ?? 'sha256-0000000000000000',
      rootDomain: `${cfg.publicBaseUrl}/published`,
      trialEndsAt: null,
      suggestedSlug: slugify(plan.title),
      canShareInGallery: true,
      galleryUrl: `${cfg.publicBaseUrl}/published`,
      site,
    },
  });
});

planDesignRoutes.post('/:id/design/publish', async (c) => {
  const planId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = publishSiteSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Payload tidak valid.', issues: parsed.error.issues }, 400);

  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const project = await designRepo.getProject(planId);
  if (!project) return c.json({ error: 'Desain belum ada.' }, 400);

  const trialEndsAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  await designRepo.upsertPublish(planId, { slug: parsed.data.slug, status: 'live', inGallery: parsed.data.inGallery, publishedRevision: project.revision, trialEndsAt });
  const site = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  return c.json({ publish: { canPublish: true, blockedReason: null, currentRevision: project.revision, rootDomain: `${cfg.publicBaseUrl}/published`, trialEndsAt, suggestedSlug: parsed.data.slug, canShareInGallery: true, galleryUrl: `${cfg.publicBaseUrl}/published`, site } });
});

planDesignRoutes.delete('/:id/design/publish', async (c) => {
  const planId = c.req.param('id');
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const existing = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  if (!existing) return c.json({ error: 'Situs belum dipublikasikan.' }, 404);

  await designRepo.upsertPublish(planId, { slug: existing.slug, status: 'offline', inGallery: false, publishedRevision: existing.publishedRevision, offlineReason: 'Situs sedang diturunkan. Publikasikan lagi kapan saja.' });
  return c.json({ publish: { canPublish: true, blockedReason: null, currentRevision: existing.publishedRevision, rootDomain: `${cfg.publicBaseUrl}/published`, site: await designRepo.getPublish(planId, cfg.publicBaseUrl) } });
});

planDesignRoutes.get('/:id/design/export', async (c) => {
  const planId = c.req.param('id');
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const plan = await planRepo.getPlan(planId);
  if (!plan) return c.json({ error: 'Plan tidak ditemukan.' }, 404);
  const pagesParam = c.req.query('pages');
  const filterIds = pagesParam ? new Set(pagesParam.split(',').map((s) => s.trim())) : null;
  const allPages = await designRepo.getPages(planId);
  const pages = filterIds ? allPages.filter((p) => filterIds.has(p.id)) : allPages;
  if (pages.length === 0) return c.json({ error: 'Belum ada halaman untuk diekspor.' }, 400);

  const system = await designRepo.getSystem(planId);
  const zipBytes = buildDesignZip({ plan, tokens: system?.tokens ?? DEFAULT_DESIGN_TOKENS, pages, modules: await designRepo.getModules(planId) });
  return new Response(zipBytes as unknown as BodyInit, {
    status: 200,
    headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${slugify(plan.title)}-desain.zip"` },
  });
});
