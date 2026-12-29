import { Hono } from 'hono';
import type { AiModelInfo } from '@desainview/shared';
import { getConfig } from '../env.js';
import { LOCAL_USER_ID } from '../db/client.js';
import { AI_MODELS, ANDAL_SKILLS, STARTER_TEMPLATES } from '../design/catalog-data.js';
import {
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  checkUnlockRateLimit,
  isRequestAuthorized,
  isSafeHttpUrl,
  resetUnlockRateLimit,
  verifyAccessKey,
} from '../security.js';

export const authRoutes = new Hono();

// 5-minute cache for live free models from OpenAI-compatible provider (e.g. NaraRouter)
let cachedModels: { expiresAt: number; baseUrl: string; models: AiModelInfo[] } | null = null;

interface ProviderModelRow {
  id?: string;
  name?: string;
  owned_by?: string;
  context_window?: number;
  vision?: boolean;
  input_idr_per_1k?: number;
  output_idr_per_1k?: number;
  input_idr_per_1m?: number;
  output_idr_per_1m?: number;
}

async function fetchFreeModelsFromProvider(): Promise<AiModelInfo[]> {
  const cfg = getConfig();
  if (!cfg.aiApiKey || !isSafeHttpUrl(cfg.aiBaseUrl)) {
    return AI_MODELS;
  }

  const now = Date.now();
  if (cachedModels && cachedModels.baseUrl === cfg.aiBaseUrl && cachedModels.expiresAt > now) {
    return cachedModels.models;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${cfg.aiBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.aiApiKey}` },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!res.ok) return AI_MODELS;
    const json = (await res.json()) as { data?: ProviderModelRow[] };
    const rows = Array.isArray(json.data) ? json.data : [];

    // Filter strictly to free chat/LLM models (exclude video/image-only entries with no context_window)
    const freeChat = rows.filter((m) => {
      const id = String(m.id ?? '').toLowerCase();
      if (!id) return false;
      const isChat = typeof m.context_window === 'number' && m.context_window > 0;
      const isFreeId = id.includes('free');
      const isZeroCost = m.input_idr_per_1k === 0 && m.output_idr_per_1k === 0;
      return isChat && (isFreeId || isZeroCost);
    });

    if (freeChat.length === 0) {
      const configuredFallback: AiModelInfo[] = [
        {
          id: 'auto',
          slug: 'auto',
          name: 'Auto',
          vendor: 'Auto',
          kind: 'text',
          contextLength: 128000,
          inputPerMTok: 0,
          outputPerMTok: 0,
          supportsImages: false,
          tier: 'Bawaan',
          blurb: `Default (${cfg.aiModel})`,
        },
        {
          id: cfg.aiModel,
          slug: cfg.aiModel,
          name: cfg.aiModel,
          vendor: 'Provider',
          kind: 'text',
          contextLength: 128000,
          inputPerMTok: 0,
          outputPerMTok: 0,
          supportsImages: false,
          tier: 'Gratis',
          blurb: 'Model default dari konfigurasi server',
        },
      ];
      return configuredFallback;
    }

    const mapped: AiModelInfo[] = [
      {
        id: 'auto',
        slug: 'auto',
        name: 'Auto',
        vendor: 'Auto',
        kind: 'text',
        contextLength: 1000000,
        inputPerMTok: 0,
        outputPerMTok: 0,
        supportsImages: true,
        tier: 'Bawaan',
        blurb: `Otomatis (${cfg.aiModel})`,
      },
      ...freeChat.map((m) => {
        const id = String(m.id);
        return {
          id,
          slug: id,
          name: String(m.name || id),
          vendor: String(m.owned_by || 'NaraRouter'),
          kind: 'text' as const,
          contextLength: Number(m.context_window ?? 128000),
          inputPerMTok: Number(m.input_idr_per_1m ?? 0),
          outputPerMTok: Number(m.output_idr_per_1m ?? 0),
          supportsImages: Boolean(m.vision),
          tier: 'Gratis' as const,
          blurb: `Model gratis · Konteks ${Math.round(Number(m.context_window ?? 0) / 1000)}K`,
        };
      }),
    ];

    cachedModels = { expiresAt: now + 5 * 60 * 1000, baseUrl: cfg.aiBaseUrl, models: mapped };
    return mapped;
  } catch {
    return AI_MODELS;
  }
}

authRoutes.get('/auth/get-session', (c) => {
  const cfg = getConfig();
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  const keyRequired = Boolean(cfg.appAccessKey);
  const unlocked = !keyRequired || isRequestAuthorized(c.req.header('x-access-key'), c.req.header('cookie'), cfg.appAccessKey);

  return c.json({
    session: unlocked
      ? { id: 'owner-session', userId: LOCAL_USER_ID, expiresAt: expires, createdAt: now, updatedAt: now }
      : null,
    user: unlocked
      ? { id: LOCAL_USER_ID, name: 'Workspace Owner', email: 'owner@desainview.app', emailVerified: true, role: 'user', onboardingCompleted: true, createdAt: now, updatedAt: now }
      : null,
    accessGate: { required: keyRequired, unlocked },
  });
});

authRoutes.post('/auth/unlock', async (c) => {
  const cfg = getConfig();
  if (!cfg.appAccessKey) return c.json({ ok: true });

  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local';
  const rl = checkUnlockRateLimit(ip);
  if (!rl.allowed) {
    c.header('Retry-After', String(rl.retryAfterSec ?? 60));
    return c.json({ ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }

  const body = (await c.req.json().catch(() => ({}))) as { key?: string };
  if (!verifyAccessKey(body.key, cfg.appAccessKey)) {
    return c.json({ ok: false, error: 'Kode akses tidak cocok.' }, 401);
  }

  resetUnlockRateLimit(ip);
  const proto = c.req.header('x-forwarded-proto') || (c.req.url.startsWith('https://') ? 'https' : 'http');
  c.header('Set-Cookie', buildSessionSetCookieHeader(cfg.appAccessKey, proto === 'https'));
  return c.json({ ok: true });
});

authRoutes.post('/auth/logout', (c) => {
  c.header('Set-Cookie', buildClearSessionCookieHeader());
  return c.json({ ok: true });
});

authRoutes.get('/subscription/status', (c) => {
  const cfg = getConfig();
  return c.json({
    planType: 'self-hosted',
    designPlan: true,
    aiConfigured: Boolean(cfg.aiApiKey),
    aiModel: cfg.aiModel,
    aiDesignModel: cfg.aiDesignModel,
    limits: {
      prdPerMonth: 9999,
      chatMessagesPerMonth: 99999,
      coachingSessionsPerMonth: 999,
      pdfDownloadEnabled: true,
      premiumAddons: true,
      revisionChatEnabled: true,
      learningContentAccess: 'full',
    },
    prdUsage: { used: 0, limit: 9999, addonCredits: 0 },
    chatUsage: { used: 0, limit: 99999, addonCredits: 0 },
    addonCredits: { prdCredits: 0, chatCredits: 0, coachingCredits: 0, hasHistory: false },
    subscription: null,
  });
});

authRoutes.get('/andal/models', async (c) => {
  const models = await fetchFreeModelsFromProvider();
  return c.json({ models });
});
authRoutes.get('/andal/skills', (c) => c.json({ skills: ANDAL_SKILLS }));
authRoutes.get('/templates', (c) => c.json({ templates: STARTER_TEMPLATES }));
