import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { newDb } from 'pg-mem';
import { unzipSync } from 'fflate';
import { SCHEMA_SQL_PATH, seedDefaults, setDbForTest, type DbClientLike } from '../db/client.js';
import { createApp } from '../index.js';

function parseSseFrames(raw: string): Array<{ id?: string; event?: string; data: unknown }> {
  const frames: Array<{ id?: string; event?: string; data: unknown }> = [];
  for (const block of raw.split('\n\n')) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith(':')) continue;
    let id: string | undefined;
    let event: string | undefined;
    let dataLine = '';
    for (const line of trimmed.split('\n')) {
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
    }
    frames.push({ id, event, data: dataLine ? JSON.parse(dataLine) : null });
  }
  return frames;
}

/**
 * Strictly test-only local OpenAI-compatible HTTP server so we can verify
 * real live fetch/SSE streaming & JSON parsing with zero mock code in app runtime!
 */
function startTestLlmServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}') as { stream?: boolean; messages?: Array<{ role: string; content: string }> };
    const sys = body.messages?.[0]?.content ?? '';
    const usr = body.messages?.[1]?.content ?? '';

    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const text = 'Cakupan proyek sudah jelas. Siap lanjut membuat PRD lengkap.';
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Menganalisis jawaban user. ' } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    let content = 'OK';
    if (sys.includes('3 pertanyaan klarifikasi')) {
      content = JSON.stringify({
        intro: 'Sebelum menulis PRD, jawab 3 pertanyaan singkat:',
        questions: [
          { question: 'Siapa penggunanya?', options: ['Solo owner', 'Tim kecil', 'Publik'] },
          { question: 'Fokus utama?', options: ['Dashboard', 'Input cepat', 'Laporan'] },
          { question: 'Cakupan MVP?', options: ['Sederhana', 'Dengan CSV', 'Multi-role'] },
        ],
        templateReason: 'Starter ringan untuk MVP cepat',
      });
    } else if (sys.includes('TEPAT 7 heading Inggris')) {
      content = `# PRD — Test App
## 1. Overview
Ringkasan produk.
## 2. Requirements
Kebutuhan fungsional.
## 3. Core Features
### 3.1 Dashboard
Ringkasan harian.
## 4. User Flow
\`\`\`mermaid
flowchart TD
A[Start] --> B[End]
\`\`\`
## 5. Architecture
\`\`\`mermaid
flowchart LR
UI --> API --> DB
\`\`\`
## 6. Database Schema
Tabel utama.
## 7. Tech Stack
React + Hono + PostgreSQL`;
    } else if (sys.includes('Ekstrak 3–6 fitur utama')) {
      content = JSON.stringify({
        features: [
          {
            name: 'Dashboard',
            icon: 'layout-dashboard',
            phase: 1,
            priority: 'high',
            summary: 'KPI ringkas.',
            subFeatures: [{ name: 'Kartu Saldo', summary: 'Saldo harian.', spec: '### Tujuan\nSaldo instan' }],
          },
        ],
      });
    } else if (sys.includes('2–3 task teknis')) {
      content = JSON.stringify({
        tasks: [
          {
            featureName: 'Kartu Saldo',
            layer: 'frontend',
            priority: 'high',
            title: 'Bangun Kartu Saldo',
            description: 'Tampilkan angka saldo harian.',
            prompt: '# Task: Bangun Kartu Saldo',
          },
        ],
      });
    } else if (sys.includes('Bandingkan PRD terbaru')) {
      content = JSON.stringify({
        featureOps: [{ op: 'add', name: 'Notifikasi WA', summary: 'Kirim ringkasan harian.' }],
        taskOps: [{ op: 'add', featureName: 'Notifikasi WA', title: 'Integrasi WA', summary: 'Endpoint kirim WA' }],
      });
    } else if (sys.includes('Usulkan 4 halaman utama')) {
      content = JSON.stringify({
        message: 'Saya mengusulkan 2 halaman inti.',
        industry: 'saas',
        pages: [
          { id: 'dashboard', name: 'Dashboard Utama', route: '/', purpose: 'Ringkasan KPI', composition: 'KPI + list', primaryInteraction: 'Tambah', pageType: 'dashboard' },
          { id: 'laporan', name: 'Laporan', route: '/laporan', purpose: 'Rekap bulanan', composition: 'Tabel + export', primaryInteraction: 'Download CSV', pageType: 'report' },
        ],
      });
    } else if (sys.includes('SATU dokumen HTML lengkap')) {
      content = `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>:root { --color-primary: #1257E3; }</style></head><body><h1>${usr.slice(0, 24)}</h1></body></html>`;
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'test/openai-compat', choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 120 } }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}/v1`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

describe('DesainView Production API (Postgres + Live OpenAI-Compatible + SSE)', () => {
  let llmServer: { url: string; close: () => Promise<void> };
  let app: ReturnType<typeof createApp>;

  before(async () => {
    llmServer = await startTestLlmServer();
  });

  after(async () => {
    await llmServer.close();
  });

  beforeEach(async () => {
    const mem = newDb();
    const { Pool } = mem.adapters.createPg();
    const pool = new Pool() as unknown as DbClientLike;
    const rawSchema = readFileSync(SCHEMA_SQL_PATH, 'utf-8')
      .replace(/::jsonb/g, '')
      .replace(/JSONB/gi, 'JSON');
    await pool.query(rawSchema);
    await seedDefaults(pool);
    setDbForTest(pool);

    process.env.AI_BASE_URL = llmServer.url;
    process.env.AI_API_KEY = 'sk-test-only';
    process.env.AI_MODEL = 'test/openai-compat';
    process.env.APP_ACCESS_KEY = '';
    process.env.DATABASE_URL = 'postgresql://test-only';
    app = createApp();
  });

  it('returns 503 AI_NOT_CONFIGURED when AI_API_KEY is missing (no mock fallback)', async () => {
    process.env.AI_API_KEY = '';
    const { planId } = (await (
      await app.request('/api/plan/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idea: 'Tes tanpa API key' }),
      })
    ).json()) as { planId: string };

    const res = await app.request('/api/plan/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, message: 'halo' }),
    });
    assert.equal(res.status, 503);
    const json = (await res.json()) as { code: string };
    assert.equal(json.code, 'AI_NOT_CONFIGURED');
  });

  it('enforces APP_ACCESS_KEY gate, HttpOnly cookie auth, and security headers', async () => {
    process.env.APP_ACCESS_KEY = 'rahasia-123';
    const unauth = await app.request('/api/plan/list');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(unauth.headers.get('cache-control'), 'no-store');

    const auth = await app.request('/api/plan/list', { headers: { 'x-access-key': 'rahasia-123' } });
    assert.equal(auth.status, 200);

    // HttpOnly cookie flow (enables EventSource & direct export links)
    const unlock = await app.request('/api/auth/unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'rahasia-123' }),
    });
    assert.equal(unlock.status, 200);
    const setCookie = unlock.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.includes('dv_session=') && setCookie.includes('HttpOnly'));
    const cookieVal = setCookie.split(';')[0];
    const cookieList = await app.request('/api/plan/list', { headers: { cookie: cookieVal } });
    assert.equal(cookieList.status, 200);

    // Reflected XSS check on /published/:slug 404 HTML
    const xss = await app.request('/published/%3Cimg%20src=x%20onerror=alert(1)%3E');
    assert.equal(xss.status, 404);
    const xssBody = await xss.text();
    assert.ok(!xssBody.includes('<img src=x onerror=alert(1)>'));
    assert.ok(xssBody.includes('&lt;img'));

    // Private plan share should return 404 when unauthenticated
    const shareUnauth = await app.request('/api/public/share/nonexistent-private-id');
    assert.equal(shareUnauth.status, 404);
  });

  it('runs full Live AI flow: Chat v1 -> PRD -> Roadmap -> Tasks -> Reconcile -> Bundle ZIP', async () => {
    const { planId } = (await (
      await app.request('/api/plan/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idea: 'Buatkan aplikasi CatatKas UMKM' }),
      })
    ).json()) as { planId: string };

    const c1 = await app.request('/api/plan/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, message: 'Mulai rencanakan' }),
    });
    assert.equal(c1.status, 200);
    assert.equal(c1.headers.get('x-vercel-ai-ui-message-stream'), 'v1');
    assert.ok(parseSseFrames(await c1.text()).some((f) => (f.data as { toolName?: string })?.toolName === 'ask_quick_questions'));

    const c2 = await app.request('/api/plan/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, message: 'Jawaban', answers: { q0: 'Solo owner' } }),
    });
    assert.ok(parseSseFrames(await c2.text()).some((f) => (f.data as { toolName?: string })?.toolName === 'offer_prd'));

    const prdRes = await app.request('/api/plan/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId }),
    });
    assert.equal(prdRes.status, 200);
    const { document } = (await prdRes.json()) as { document: { contentMd: string } };
    assert.ok(document.contentMd.includes('```mermaid'));

    assert.equal((await app.request('/api/plan/roadmap/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planId }) })).status, 200);
    assert.equal((await app.request('/api/plan/tasks/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planId }) })).status, 200);

    const rec = await app.request(`/api/plan/${planId}/reconcile`, { method: 'POST' });
    assert.equal(rec.status, 200);
    const recJson = (await rec.json()) as { reconcile: { featureOps: unknown[]; taskOps: unknown[] } };
    assert.equal(recJson.reconcile.featureOps.length, 1);
    assert.equal(recJson.reconcile.taskOps.length, 1);

    const bundle = await app.request(`/api/plan/${planId}/export/bundle.zip`);
    assert.equal(bundle.status, 200);
    assert.ok(Object.keys(unzipSync(new Uint8Array(await bundle.arrayBuffer()))).some((k) => k.endsWith('/PRD.md')));
  });

  it('runs Live Desain flow, <=20 token Zod rule, SSE replay Last-Event-ID, publish, and Vite ZIP export', async () => {
    const { planId } = (await (
      await app.request('/api/plan/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idea: 'Dashboard Keuangan Clearday untuk UMKM', designFirst: true }),
      })
    ).json()) as { planId: string };

    assert.equal((await app.request(`/api/plan/${planId}/design/proposal`, { method: 'POST' })).status, 200);
    assert.equal((await app.request(`/api/plan/${planId}/design/runs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pageIds: ['dashboard'] }) })).status, 201);

    const ac1 = new AbortController();
    const s1 = await app.request(`/api/plan/${planId}/design/stream`, { signal: ac1.signal });
    const r1 = s1.body!.getReader();
    const readyFrames = parseSseFrames(new TextDecoder().decode((await r1.read()).value));
    assert.equal(readyFrames[0].event, 'design.ready');
    const cursor = readyFrames[0].id!;
    await r1.cancel();
    ac1.abort();

    const badPatch = await app.request(`/api/plan/${planId}/design/system`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: Array.from({ length: 21 }, (_, i) => ({ name: `--x-${i}`, type: 'color', value: '#000000' })) }),
    });
    assert.equal(badPatch.status, 400);

    const okPatch = await app.request(`/api/plan/${planId}/design/system`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: [{ name: '--color-primary', type: 'color', value: '#1257E3' }] }),
    });
    assert.equal(okPatch.status, 200);

    const ac2 = new AbortController();
    const s2 = await app.request(`/api/plan/${planId}/design/stream`, { headers: { 'Last-Event-ID': cursor }, signal: ac2.signal });
    const r2 = s2.body!.getReader();
    const replayFrames = parseSseFrames(new TextDecoder().decode((await r2.read()).value));
    assert.equal(replayFrames[0].event, 'design.changed');
    assert.ok(!replayFrames.some((f) => f.event === 'design.ready'));
    await r2.cancel();
    ac2.abort();

    assert.equal((await app.request(`/api/plan/${planId}/design/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'clearday-test' }) })).status, 200);
    const pubLive = await app.request('/published/clearday-test');
    assert.equal(pubLive.status, 200);
    assert.ok((pubLive.headers.get('content-security-policy') ?? '').includes('sandbox allow-scripts'));
    assert.equal((await app.request(`/api/plan/${planId}/design/publish`, { method: 'DELETE' })).status, 200);
    assert.equal((await app.request('/published/clearday-test')).status, 404);

    const zipRes = await app.request(`/api/plan/${planId}/design/export?pages=dashboard`);
    assert.equal(zipRes.status, 200);
    const files = Object.keys(unzipSync(new Uint8Array(await zipRes.arrayBuffer())));
    assert.ok(files.some((f) => f.endsWith('/package.json')));
    assert.ok(files.some((f) => f.endsWith('/src/styles/tokens.css')));
    assert.ok(files.some((f) => f.endsWith('/src/pages/dashboard.page.jsx')));
  });
});
