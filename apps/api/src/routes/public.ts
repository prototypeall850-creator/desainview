import { Hono } from 'hono';
import { DesignRepository, PlanRepository } from '../db/repositories.js';
import { getConfig } from '../env.js';
import { escapeHtml, isRequestAuthorized } from '../security.js';

export const publicRoutes = new Hono();

const PUBLISHED_SANDBOX_CSP =
  "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; img-src data: https:;";

publicRoutes.get('/api/public/share/:slug', async (c) => {
  const slug = c.req.param('slug');
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();

  // Only allow unauthenticated read if the plan has an active live published site,
  // OR if the caller holds a valid owner access key / session cookie.
  const cfg = getConfig();
  const isOwner =
    !cfg.appAccessKey || isRequestAuthorized(c.req.header('x-access-key'), c.req.header('cookie'), cfg.appAccessKey);

  const pub = await designRepo.getPublishedBySlug(slug);
  const planId = pub && pub.site.status === 'live' ? pub.planId : isOwner ? slug : null;
  if (!planId) {
    return c.json({ error: 'Snapshot proyek tidak ditemukan atau belum dipublikasikan.' }, 404);
  }

  const real = await planRepo.getPlan(planId);
  if (!real) {
    return c.json({ error: 'Snapshot proyek tidak ditemukan.' }, 404);
  }
  return c.json({
    snapshot: {
      version: 1,
      plan: real,
      chat: await planRepo.getMessages(real.id),
      documents: await planRepo.getDocuments(real.id),
      features: await planRepo.getFeatures(real.id),
      tasks: await planRepo.getTasks(real.id),
      design: await designRepo.getPages(real.id),
    },
    updatedAt: real.updatedAt,
  });
});

publicRoutes.get('/published/:slug', async (c) => {
  const slug = c.req.param('slug');
  const safeSlug = escapeHtml(slug);
  const designRepo = new DesignRepository();
  const found = await designRepo.getPublishedBySlug(slug);
  if (!found || found.site.status !== 'live') {
    return c.html(
      `<!doctype html><html lang="id"><body style="font-family:Inter,system-ui;background:#FCFCFE;color:#0B1220;display:grid;place-items:center;min-height:100vh;margin:0"><div style="text-align:center"><h1>Situs Tidak Aktif</h1><p style="color:#5A6475">Halaman <code>${safeSlug}</code> sedang diturunkan atau tidak ditemukan.</p></div></body></html>`,
      404
    );
  }
  const pages = await designRepo.getPages(found.planId);
  const first = pages[0];
  if (!first) return c.text('No pages compiled yet.', 404);
  c.header('Content-Security-Policy', PUBLISHED_SANDBOX_CSP);
  c.header('X-Content-Type-Options', 'nosniff');
  return c.html(first.html);
});
