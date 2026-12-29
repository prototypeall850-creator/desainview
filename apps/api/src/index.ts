import { existsSync, readFileSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { getConfig } from './env.js';
import { getDb, runMigrations } from './db/client.js';
import { isRequestAuthorized } from './security.js';
import { authRoutes } from './routes/auth.js';
import { planRoutes } from './routes/plans.js';
import { designCatalogRoutes, planDesignRoutes } from './routes/design.js';
import { publicRoutes } from './routes/public.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

export function createApp() {
  const cfg = getConfig();
  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return '';
        return cfg.allowedOrigins.includes(origin) ? origin : '';
      },
      credentials: true,
    })
  );

  // Baseline security headers
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    if (c.req.path.startsWith('/api/')) {
      c.header('Cache-Control', 'no-store');
    } else if (!c.req.path.startsWith('/published/')) {
      c.header('X-Frame-Options', 'SAMEORIGIN');
    }
  });

  // Optional simple access key gate (Opsi A): accepts HttpOnly session cookie OR x-access-key header
  const requireAccess = async (c: Parameters<Parameters<typeof app.use>[1]>[0], next: () => Promise<void>) => {
    const key = getConfig().appAccessKey;
    if (!key) return next();
    if (!isRequestAuthorized(c.req.header('x-access-key'), c.req.header('cookie'), key)) {
      return c.json({ error: 'Kode akses diperlukan.', code: 'ACCESS_KEY_REQUIRED' }, 401);
    }
    return next();
  };

  app.get('/api/health', (c) => {
    const current = getConfig();
    return c.json({
      ok: true,
      database: Boolean(current.databaseUrl) ? 'configured' : 'missing',
      aiConfigured: Boolean(current.aiApiKey),
      aiModel: current.aiModel,
      aiDesignModel: current.aiDesignModel,
      accessGate: Boolean(current.appAccessKey),
    });
  });

  app.use('/api/andal/*', requireAccess);
  app.use('/api/plan/*', requireAccess);
  app.use('/api/design/*', requireAccess);
  app.route('/api', authRoutes);
  app.route('/api/design', designCatalogRoutes);
  app.route('/api/plan', planRoutes);
  app.route('/api/plan', planDesignRoutes);
  app.route('/', publicRoutes);

  // Serve built Vite SPA in single-container production (Docker)
  app.get('*', (c) => {
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/published/')) {
      return c.text('Not Found', 404);
    }
    const dist = resolve(getConfig().webDistDir);
    if (!existsSync(dist)) return c.text('DesainView API ready (web dist not built yet).', 200);
    const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
    const candidate = resolve(join(dist, reqPath));
    const safeCandidate = candidate === dist || candidate.startsWith(dist + sep);
    if (safeCandidate && existsSync(candidate) && extname(candidate)) {
      const mime = MIME_TYPES[extname(candidate)] ?? 'application/octet-stream';
      return new Response(readFileSync(candidate), { headers: { 'content-type': mime } });
    }
    const indexHtml = join(dist, 'index.html');
    if (existsSync(indexHtml)) {
      return c.html(readFileSync(indexHtml, 'utf-8'));
    }
    return c.text('Not Found', 404);
  });

  return app;
}

const isMain = !process.env.VERCEL && Boolean(process.argv[1] && process.argv[1].endsWith('index.ts'));
if (isMain) {
  (async () => {
    const cfg = getConfig();
    if (!cfg.databaseUrl) {
      console.error('FATAL: DATABASE_URL belum diisi di .env (Supabase URI atau Docker PostgreSQL).');
      process.exit(1);
    }
    await runMigrations(getDb());
    const app = createApp();
    serve({ fetch: app.fetch, port: cfg.port }, (info) => {
      console.log(`DesainView running on http://localhost:${info.port} (AI configured=${Boolean(cfg.aiApiKey)}, model=${cfg.aiModel})`);
    });
  })().catch((err) => {
    console.error('Startup failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
