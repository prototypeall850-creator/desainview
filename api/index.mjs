// apps/api/src/vercel.ts
import { handle } from "hono/vercel";

// apps/api/src/index.ts
import { existsSync as existsSync2, readFileSync as readFileSync3 } from "node:fs";
import { join, extname, resolve as resolve3, sep } from "node:path";
import { Hono as Hono5 } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";

// apps/api/src/env.ts
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
var __dirname = dirname(fileURLToPath(import.meta.url));
var rootEnvPath = resolve(__dirname, "../../../.env");
var apiEnvPath = resolve(__dirname, "../.env");
function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadEnvFile(rootEnvPath);
loadEnvFile(apiEnvPath);
function getConfig() {
  const aiApiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "";
  const aiModel = process.env.AI_MODEL || process.env.OPENAI_MODEL || "deepseek/deepseek-chat";
  const rawOrigins = process.env.ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001";
  return {
    port: Number(process.env.PORT || 3001),
    databaseUrl: process.env.DATABASE_URL || "",
    aiBaseUrl: (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, ""),
    aiApiKey,
    aiModel,
    aiDesignModel: process.env.AI_DESIGN_MODEL || aiModel,
    appAccessKey: process.env.APP_ACCESS_KEY || "",
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || "http://localhost:3001").replace(/\/+$/, ""),
    allowedOrigins: rawOrigins.split(",").map((s) => s.trim()).filter(Boolean),
    webDistDir: process.env.WEB_DIST_DIR || resolve(__dirname, "../../web/dist")
  };
}

// apps/api/src/db/client.ts
import pg from "pg";
import { readFileSync as readFileSync2 } from "node:fs";
import { dirname as dirname2, resolve as resolve2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { randomUUID } from "node:crypto";
var { Pool } = pg;
var __dirname2 = dirname2(fileURLToPath2(import.meta.url));
var SCHEMA_SQL_PATH = resolve2(__dirname2, "./schema.postgres.sql");
var LOCAL_USER_ID = "default-user";
var LOCAL_WORKSPACE_ID = "default-workspace";
var poolInstance = null;
function needsSsl(databaseUrl) {
  return /supabase\.co|supabase\.com|sslmode=require/i.test(databaseUrl);
}
function getDb() {
  if (poolInstance) return poolInstance;
  const cfg = getConfig();
  if (!cfg.databaseUrl) {
    throw new Error(
      "DATABASE_URL belum diisi. Salin .env.example menjadi .env lalu isi URI Supabase atau Docker PostgreSQL."
    );
  }
  const pool = new Pool({
    connectionString: cfg.databaseUrl,
    max: 10,
    idleTimeoutMillis: 3e4,
    connectionTimeoutMillis: 1e4,
    ssl: needsSsl(cfg.databaseUrl) ? { rejectUnauthorized: false } : void 0
  });
  poolInstance = pool;
  return poolInstance;
}
async function runMigrations(db = getDb()) {
  const sql = readFileSync2(SCHEMA_SQL_PATH, "utf-8");
  await db.query(sql);
  await seedDefaults(db);
}
async function seedDefaults(db = getDb()) {
  await db.query(
    `INSERT INTO users (id, name, email, role, onboarding_completed)
     VALUES ($1, $2, $3, 'user', true)
     ON CONFLICT (id) DO NOTHING`,
    [LOCAL_USER_ID, "Workspace Owner", "owner@desainview.app"]
  );
  await db.query(
    `INSERT INTO credit_ledger (id, user_id, bucket, entry_type, amount, ref_type, ref_id, idempotency_key)
     VALUES ($1, $2, 'design_free', 'grant', 500, 'seed', 'initial', 'seed:initial:grant')
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [randomUUID(), LOCAL_USER_ID]
  );
}

// apps/api/src/security.ts
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
var SESSION_COOKIE_NAME = "dv_session";
var SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
function escapeHtml(input) {
  return String(input).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest();
}
function verifyAccessKey(supplied, expected) {
  if (!expected) return true;
  if (!supplied) return false;
  return timingSafeEqual(sha256(supplied), sha256(expected));
}
function computeSessionSignature(exp, secret) {
  return createHmac("sha256", secret).update(`dv:v1:${exp}`).digest("base64url");
}
function createSessionCookieValue(secret) {
  const exp = Math.floor(Date.now() / 1e3) + SESSION_MAX_AGE_SECONDS;
  const sig = computeSessionSignature(exp, secret);
  return `${exp}.${sig}`;
}
function parseCookieHeader(cookieHeader, name) {
  if (!cookieHeader) return void 0;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return void 0;
}
function verifySessionCookie(cookieHeader, secret) {
  if (!secret) return true;
  const token = parseCookieHeader(cookieHeader, SESSION_COOKIE_NAME);
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  const sig = token.slice(dot + 1);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1e3)) return false;
  const expectedSig = computeSessionSignature(exp, secret);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
function isRequestAuthorized(headerKey, cookieHeader, secret) {
  if (!secret) return true;
  if (verifyAccessKey(headerKey, secret)) return true;
  return verifySessionCookie(cookieHeader, secret);
}
function buildSessionSetCookieHeader(secret, isHttps) {
  const val = encodeURIComponent(createSessionCookieValue(secret));
  const parts = [
    `${SESSION_COOKIE_NAME}=${val}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}
function buildClearSessionCookieHeader() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}
var unlockAttempts = /* @__PURE__ */ new Map();
var MAX_UNLOCK_ATTEMPTS = 12;
var UNLOCK_WINDOW_MS = 15 * 60 * 1e3;
function checkUnlockRateLimit(ip) {
  const now = Date.now();
  const entry = unlockAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    unlockAttempts.set(ip, { count: 1, resetAt: now + UNLOCK_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= MAX_UNLOCK_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1e3) };
  }
  entry.count += 1;
  return { allowed: true };
}
function resetUnlockRateLimit(ip) {
  unlockAttempts.delete(ip);
}
function isSafeHttpUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// apps/api/src/routes/auth.ts
import { Hono } from "hono";

// apps/api/src/design/catalog-data.ts
var STARTER_TEMPLATES = [
  {
    id: "tpl-nextjs-starter",
    slug: "desainview-starter",
    name: "Starter Next JS",
    description: "Fondasi website modern dengan autentikasi, database siap pakai, dan Docker.",
    tier: "free",
    latestVersion: "0.1.0",
    displayStack: ["Next.js", "Node.js", "PostgreSQL", "Docker"],
    techStack: { frontend: "nextjs", backend: "nodejs", database: "postgresql", deployment: "docker" },
    includes: ["Struktur bersih", "Siap Docker"]
  },
  {
    id: "tpl-mobile-monorepo",
    slug: "desainview-mobile",
    name: "Aplikasi HP (Monorepo)",
    description: "Starter mobile + API untuk aplikasi yang dipakai langsung dari ponsel.",
    tier: "free",
    latestVersion: "0.1.0",
    displayStack: ["Expo", "React Native", "Node.js", "SQLite"],
    techStack: { frontend: "react-native", backend: "nodejs", database: "sqlite", deployment: "eas" },
    includes: ["Login", "Navigasi tab"]
  },
  {
    id: "tpl-saas-pro",
    slug: "desainview-saas-pro",
    name: "SaaS Template Lengkap",
    description: "Template SaaS multi-tenant lengkap dengan billing, dashboard admin, dan email.",
    tier: "paid",
    latestVersion: "1.2.0",
    displayStack: ["React", "Vite", "Hono", "PostgreSQL"],
    techStack: { frontend: "react-vite", backend: "hono", database: "postgresql", deployment: "docker" },
    includes: ["Auth", "Billing", "Admin"]
  }
];
var DESIGN_SYSTEM_PRESETS = [
  {
    id: "sunlit-ledger",
    name: "Sunlit Ledger",
    description: "Produktivitas hangat: kanvas bersih, kontras tajam, dan sinyal oranye terarah.",
    palette: ["#000000", "#4F4F4F", "#1D1E1C", "#FFFFFF", "#FA5D00"],
    primaryColor: "#ea580c",
    canvasColor: "#fafaf9",
    surfaceColor: "#ffffff",
    textColor: "#1c1917",
    fontFamily: "'Manrope', system-ui, sans-serif"
  },
  {
    id: "emerald-kas",
    name: "Emerald Kas",
    description: "Keuangan UMKM yang ramah mata: kanvas sage lembut dan hijau profesional.",
    palette: ["#166534", "#2f9e63", "#e3f0e6", "#ffffff", "#16211a"],
    primaryColor: "#166534",
    canvasColor: "#f4f6f3",
    surfaceColor: "#ffffff",
    textColor: "#16211a",
    fontFamily: "'Manrope', system-ui, sans-serif"
  },
  {
    id: "lime-ledger",
    name: "Lime Ledger",
    description: "Operasional finansial modern dengan lembar putih, tinta pekat, dan aksen lime.",
    palette: ["#E4F222", "#C9D61E", "#F4F8B8", "#0C0A08", "#F7F7F2"],
    primaryColor: "#4d7c0f",
    canvasColor: "#f7f7f2",
    surfaceColor: "#ffffff",
    textColor: "#0c0a08",
    fontFamily: "'Inter', system-ui, sans-serif"
  },
  {
    id: "violet-rail",
    name: "Violet Rail",
    description: "Dashboard developer gelap dengan aksen violet dan kontras tinggi.",
    palette: ["#553F83", "#7c3aed", "#FFFFFF", "#13111C", "#0D0C14"],
    primaryColor: "#7c3aed",
    canvasColor: "#0d0c14",
    surfaceColor: "#171522",
    textColor: "#f4f4f5",
    fontFamily: "'Inter', system-ui, sans-serif"
  },
  {
    id: "signal-lens",
    name: "Signal Lens",
    description: "Analytics jernih: chart biru, kartu putih ringan, dan hirarki angka tegas.",
    palette: ["#3BA6F1", "#3399E1", "#0A558A", "#0C0A09", "#FFFFFF"],
    primaryColor: "#0284c7",
    canvasColor: "#f8fafc",
    surfaceColor: "#ffffff",
    textColor: "#0f172a",
    fontFamily: "'Inter', system-ui, sans-serif"
  },
  {
    id: "command-orbit",
    name: "Command Orbit",
    description: "Workflow keyboard-first minimalis bertema obsidian dengan aksen perak.",
    palette: ["#E6E6E6", "#FFFFFF", "#2F3031", "#07080A", "#1C1C1D"],
    primaryColor: "#2563eb",
    canvasColor: "#0b0c0e",
    surfaceColor: "#16181c",
    textColor: "#f5f5f5",
    fontFamily: "'Inter', system-ui, sans-serif"
  },
  {
    id: "provenance-thread",
    name: "Provenance Thread",
    description: "Knowledge ops rapi dengan aksen mint zamrud dan nuansa editorial.",
    palette: ["#0C8C5E", "#006B49", "#18E299", "#08090A", "#1B211E"],
    primaryColor: "#0c8c5e",
    canvasColor: "#f3f7f5",
    surfaceColor: "#ffffff",
    textColor: "#0f1714",
    fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif"
  },
  {
    id: "decision-field",
    name: "Decision Field",
    description: "Kolaborasi visual dengan biru cobalt terang dan permukaan putih lega.",
    palette: ["#3859FF", "#314CD9", "#2A41B6", "#CDD8FF", "#FFFFFF"],
    primaryColor: "#3859ff",
    canvasColor: "#f4f6ff",
    surfaceColor: "#ffffff",
    textColor: "#111827",
    fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif"
  }
];
var DESIGN_TEMPLATES = [
  {
    id: "tpl-muara",
    name: "Muara Dashboard",
    pageCount: 3,
    palette: ["#0f6e7c", "#f2cf7c", "#e2713f", "#e3ad37", "#1b1f20"],
    isFree: true,
    usable: true,
    usageCount: 42,
    viewportWidth: 1440,
    viewportHeight: 960,
    publishedBy: { name: "DesainView", admin: true },
    category: "Dashboard"
  },
  {
    id: "tpl-telaten",
    name: "Telaten Kas UMKM",
    pageCount: 4,
    palette: ["#166534", "#2f9e63", "#e3f0e6", "#ffffff", "#16211a"],
    isFree: true,
    usable: true,
    usageCount: 89,
    viewportWidth: 1440,
    viewportHeight: 960,
    publishedBy: { name: "DesainView", admin: true },
    category: "Keuangan"
  },
  {
    id: "tpl-kripta",
    name: "Kripta Mobile",
    pageCount: 3,
    palette: ["#4f7cff", "#2ec46c", "#f2555a", "#2ee6a8", "#0b0d12"],
    isFree: true,
    usable: true,
    usageCount: 54,
    viewportWidth: 390,
    viewportHeight: 844,
    publishedBy: { name: "DesainView", admin: true },
    category: "Mobile"
  },
  {
    id: "tpl-rantau",
    name: "Rantau Landing",
    pageCount: 2,
    palette: ["#2563eb", "#38bdf8", "#f8fafc", "#0f172a", "#e2e8f0"],
    isFree: true,
    usable: true,
    usageCount: 37,
    viewportWidth: 1440,
    viewportHeight: 960,
    publishedBy: { name: "DesainView", admin: true },
    category: "Landing Page"
  },
  {
    id: "tpl-nuvio",
    name: "Nuvio Operations",
    pageCount: 3,
    palette: ["#ea580c", "#fb923c", "#fafaf9", "#1c1917", "#e7e5e4"],
    isFree: true,
    usable: true,
    usageCount: 123,
    viewportWidth: 1440,
    viewportHeight: 960,
    publishedBy: { name: "DesainView", admin: true },
    category: "SaaS"
  },
  {
    id: "tpl-kosan-dark",
    name: "Kosan Dark Analytics",
    pageCount: 2,
    palette: ["#6ea6ff", "#46d47e", "#ff7a2f", "#0b0c10", "#14151a"],
    isFree: false,
    usable: true,
    usageCount: 61,
    viewportWidth: 1440,
    viewportHeight: 960,
    publishedBy: { name: "DesainView", admin: true },
    category: "Dashboard"
  }
];
var DESIGN_REFERENCES = [
  {
    id: "dashboard-kpi-ringkas",
    title: "Dashboard KPI Ringkas",
    description: "Grid 4 KPI + grafik tren 7 hari + panel aktivitas terbaru.",
    category: "Dashboard",
    industry: "saas",
    scope: "page",
    pageTypes: ["dashboard"],
    tags: ["kpi", "chart", "sidebar", "light"],
    previewWidth: 1440,
    previewHeight: 960
  },
  {
    id: "drawer-input-cepat",
    title: "Drawer Input Transaksi Cepat",
    description: "Panel geser kanan dengan segmented control dan tombol keypad.",
    category: "Form",
    industry: "fintech",
    scope: "component",
    pageTypes: ["dashboard", "form"],
    tags: ["drawer", "form", "modal"],
    previewWidth: 460,
    previewHeight: 900
  },
  {
    id: "tabel-riwayat-filter",
    title: "Tabel Riwayat dengan Filter Bulan",
    description: "Tabel transaksi searchable dengan badge kategori dan aksi export CSV.",
    category: "Data",
    industry: "saas",
    scope: "page",
    pageTypes: ["riwayat", "list"],
    tags: ["table", "filter", "csv"],
    previewWidth: 1440,
    previewHeight: 960
  },
  {
    id: "sidebar-ikon-minimal",
    title: "Sidebar Ikon Minimal",
    description: "Navigasi kiri 248px yang otomatis menjadi drawer di mobile (<1024px).",
    category: "Layout",
    industry: "general",
    scope: "component",
    pageTypes: ["all"],
    tags: ["sidebar", "responsive", "shell"],
    previewWidth: 1440,
    previewHeight: 960
  }
];
var AI_MODELS = [
  { id: "auto", slug: "auto", name: "Auto", vendor: "DesainView", kind: "text", contextLength: 128e3, inputPerMTok: 0, outputPerMTok: 0, supportsImages: true, tier: "Bawaan", blurb: "Pilih model terbaik otomatis sesuai mode .env kamu" },
  { id: "deepseek/deepseek-chat", slug: "deepseek-chat", name: "DeepSeek Chat", vendor: "DeepSeek", kind: "text", contextLength: 128e3, inputPerMTok: 0.14, outputPerMTok: 0.28, supportsImages: false, tier: "Hemat", blurb: "Cepat & hemat untuk PRD dan struktur JSON" },
  { id: "openai/gpt-4.1-mini", slug: "gpt-4-1-mini", name: "GPT-4.1 Mini", vendor: "OpenAI", kind: "text", contextLength: 1e6, inputPerMTok: 0.4, outputPerMTok: 1.6, supportsImages: true, tier: "Hemat", blurb: "Seimbang untuk chat klarifikasi & revisi UI" },
  { id: "openai/gpt-4.1", slug: "gpt-4-1", name: "GPT-4.1", vendor: "OpenAI", kind: "text", contextLength: 1e6, inputPerMTok: 2, outputPerMTok: 8, supportsImages: true, tier: "Standar", blurb: "Akurat untuk arsitektur kompleks & kode React" },
  { id: "anthropic/claude-sonnet-4", slug: "claude-sonnet-4", name: "Claude Sonnet 4", vendor: "Anthropic", kind: "text", contextLength: 2e5, inputPerMTok: 3, outputPerMTok: 15, supportsImages: true, tier: "Mahal", blurb: "Sangat kuat untuk UI desain & refactoring PRD" },
  { id: "google/gemini-2.5-flash", slug: "gemini-2-5-flash", name: "Gemini 2.5 Flash", vendor: "Google", kind: "text", contextLength: 1e6, inputPerMTok: 0.3, outputPerMTok: 2.5, supportsImages: true, tier: "Hemat", blurb: "Cepat untuk konteks besar & multi-halaman" },
  { id: "google/gemini-2.5-pro", slug: "gemini-2-5-pro", name: "Gemini 2.5 Pro", vendor: "Google", kind: "text", contextLength: 1e6, inputPerMTok: 1.25, outputPerMTok: 10, supportsImages: true, tier: "Standar", blurb: "Penalaran mendalam untuk skema DB & alur kompleks" }
];
var ANDAL_SKILLS = [
  {
    slug: "checklist",
    name: "Pembuat Checklist",
    icon: "CheckListIcon",
    sortOrder: 10,
    usesCanvas: true,
    description: "Ubah tujuan atau permintaan jadi checklist yang dapat dicentang.",
    placeholderExisting: "Contoh: Tambahkan checklist rilis versi 1.0",
    placeholderNew: "Contoh: Persiapan launch aplikasi UMKM minggu depan"
  },
  {
    slug: "prd",
    name: "Generator PRD",
    icon: "File01Icon",
    sortOrder: 20,
    usesCanvas: true,
    description: "Ubah ide aplikasi jadi PRD high-level yang lengkap.",
    placeholderExisting: "Contoh: Tambahkan fitur pembayaran QRIS ke PRD",
    placeholderNew: "Contoh: Aplikasi pencatatan kas sederhana untuk warung"
  }
];

// apps/api/src/routes/auth.ts
var authRoutes = new Hono();
var cachedModels = null;
async function fetchFreeModelsFromProvider() {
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
    const timer = setTimeout(() => controller.abort(), 5e3);
    const res = await fetch(`${cfg.aiBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.aiApiKey}` },
      signal: controller.signal
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return AI_MODELS;
    const json = await res.json();
    const rows = Array.isArray(json.data) ? json.data : [];
    const freeChat = rows.filter((m) => {
      const id = String(m.id ?? "").toLowerCase();
      if (!id) return false;
      const isChat = typeof m.context_window === "number" && m.context_window > 0;
      const isFreeId = id.includes("free");
      const isZeroCost = m.input_idr_per_1k === 0 && m.output_idr_per_1k === 0;
      return isChat && (isFreeId || isZeroCost);
    });
    if (freeChat.length === 0) {
      const configuredFallback = [
        {
          id: "auto",
          slug: "auto",
          name: "Auto",
          vendor: "Auto",
          kind: "text",
          contextLength: 128e3,
          inputPerMTok: 0,
          outputPerMTok: 0,
          supportsImages: false,
          tier: "Bawaan",
          blurb: `Default (${cfg.aiModel})`
        },
        {
          id: cfg.aiModel,
          slug: cfg.aiModel,
          name: cfg.aiModel,
          vendor: "Provider",
          kind: "text",
          contextLength: 128e3,
          inputPerMTok: 0,
          outputPerMTok: 0,
          supportsImages: false,
          tier: "Gratis",
          blurb: "Model default dari konfigurasi server"
        }
      ];
      return configuredFallback;
    }
    const mapped = [
      {
        id: "auto",
        slug: "auto",
        name: "Auto",
        vendor: "Auto",
        kind: "text",
        contextLength: 1e6,
        inputPerMTok: 0,
        outputPerMTok: 0,
        supportsImages: true,
        tier: "Bawaan",
        blurb: `Otomatis (${cfg.aiModel})`
      },
      ...freeChat.map((m) => {
        const id = String(m.id);
        return {
          id,
          slug: id,
          name: String(m.name || id),
          vendor: String(m.owned_by || "NaraRouter"),
          kind: "text",
          contextLength: Number(m.context_window ?? 128e3),
          inputPerMTok: Number(m.input_idr_per_1m ?? 0),
          outputPerMTok: Number(m.output_idr_per_1m ?? 0),
          supportsImages: Boolean(m.vision),
          tier: "Gratis",
          blurb: `Model gratis \xB7 Konteks ${Math.round(Number(m.context_window ?? 0) / 1e3)}K`
        };
      })
    ];
    cachedModels = { expiresAt: now + 5 * 60 * 1e3, baseUrl: cfg.aiBaseUrl, models: mapped };
    return mapped;
  } catch {
    return AI_MODELS;
  }
}
authRoutes.get("/auth/get-session", (c) => {
  const cfg = getConfig();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1e3).toISOString();
  const keyRequired = Boolean(cfg.appAccessKey);
  const unlocked = !keyRequired || isRequestAuthorized(c.req.header("x-access-key"), c.req.header("cookie"), cfg.appAccessKey);
  return c.json({
    session: unlocked ? { id: "owner-session", userId: LOCAL_USER_ID, expiresAt: expires, createdAt: now, updatedAt: now } : null,
    user: unlocked ? { id: LOCAL_USER_ID, name: "Workspace Owner", email: "owner@desainview.app", emailVerified: true, role: "user", onboardingCompleted: true, createdAt: now, updatedAt: now } : null,
    accessGate: { required: keyRequired, unlocked }
  });
});
authRoutes.post("/auth/unlock", async (c) => {
  const cfg = getConfig();
  if (!cfg.appAccessKey) return c.json({ ok: true });
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "local";
  const rl = checkUnlockRateLimit(ip);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec ?? 60));
    return c.json({ ok: false, error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429);
  }
  const body = await c.req.json().catch(() => ({}));
  if (!verifyAccessKey(body.key, cfg.appAccessKey)) {
    return c.json({ ok: false, error: "Kode akses tidak cocok." }, 401);
  }
  resetUnlockRateLimit(ip);
  const proto = c.req.header("x-forwarded-proto") || (c.req.url.startsWith("https://") ? "https" : "http");
  c.header("Set-Cookie", buildSessionSetCookieHeader(cfg.appAccessKey, proto === "https"));
  return c.json({ ok: true });
});
authRoutes.post("/auth/logout", (c) => {
  c.header("Set-Cookie", buildClearSessionCookieHeader());
  return c.json({ ok: true });
});
authRoutes.get("/subscription/status", (c) => {
  const cfg = getConfig();
  return c.json({
    planType: "self-hosted",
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
      learningContentAccess: "full"
    },
    prdUsage: { used: 0, limit: 9999, addonCredits: 0 },
    chatUsage: { used: 0, limit: 99999, addonCredits: 0 },
    addonCredits: { prdCredits: 0, chatCredits: 0, coachingCredits: 0, hasHistory: false },
    subscription: null
  });
});
authRoutes.get("/andal/models", async (c) => {
  const models = await fetchFreeModelsFromProvider();
  return c.json({ models });
});
authRoutes.get("/andal/skills", (c) => c.json({ skills: ANDAL_SKILLS }));
authRoutes.get("/templates", (c) => c.json({ templates: STARTER_TEMPLATES }));

// apps/api/src/routes/plans.ts
import { randomUUID as randomUUID4 } from "node:crypto";
import { Hono as Hono2 } from "hono";

// packages/shared/src/schemas.ts
import { z } from "zod";
var createPlanSchema = z.object({
  idea: z.string().trim().min(5, "Ceritakan idemu minimal 5 karakter."),
  title: z.string().trim().min(2).max(100).optional(),
  designFirst: z.boolean().optional().default(false),
  viewport: z.enum(["desktop", "mobile"]).optional().default("desktop"),
  templateId: z.string().nullable().optional(),
  designSystemId: z.string().nullable().optional(),
  model: z.string().optional().default("auto"),
  webSearch: z.boolean().optional().default(false)
});
var patchPlanSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  starterTemplateSlug: z.string().nullable().optional(),
  promptCopied: z.boolean().optional(),
  step: z.number().int().min(1).max(4).optional(),
  questionAnswers: z.object({
    questions: z.array(
      z.object({
        question: z.string(),
        options: z.array(z.string())
      })
    ),
    answers: z.record(z.string())
  }).optional()
});
var chatRequestSchema = z.object({
  planId: z.string().min(1),
  message: z.string().trim().min(1),
  model: z.string().optional().default("auto"),
  webSearch: z.boolean().optional().default(false),
  answers: z.record(z.string()).optional(),
  starterTemplateSlug: z.string().optional()
});
var updatePrdSchema = z.object({
  contentMd: z.string().min(20),
  changeNote: z.string().max(200).optional(),
  createdBy: z.enum(["user", "agent"]).optional().default("user")
});
var updateTaskSchema = z.object({
  status: z.enum(["todo", "in_progress", "done", "failed"]).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  pasted: z.boolean().optional(),
  title: z.string().min(2).max(200).optional(),
  logMessage: z.string().max(500).optional()
});
var bulkUpdateTasksSchema = z.object({
  taskIds: z.array(z.string()).min(1).max(200),
  status: z.enum(["todo", "in_progress", "done", "failed"])
});
var designTokenSchema = z.object({
  name: z.string().regex(/^--[a-z0-9-]+$/, "Nama token harus diawali --"),
  type: z.enum([
    "color",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "lineHeight",
    "spacing",
    "radius",
    "breakpoint",
    "container"
  ]),
  value: z.string().min(1).max(200)
});
var patchDesignSystemSchema = z.object({
  tokens: z.array(designTokenSchema).min(1).max(20),
  presetId: z.string().nullable().optional()
});
var startDesignRunSchema = z.object({
  pageIds: z.array(z.string().min(1)).min(1).max(12),
  kind: z.enum(["generate", "revise"]).optional().default("generate"),
  instruction: z.string().max(2e3).optional()
});
var designChatPostSchema = z.object({
  text: z.string().trim().min(1).max(2e3),
  pageIds: z.array(z.string()).optional()
});
var publishSiteSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{2,31}$/, "Slug harus 3\u201332 karakter huruf kecil, angka, atau tanda hubung."),
  inGallery: z.boolean().optional().default(false)
});
var askQuickQuestionsToolSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).min(2)
    })
  ).min(1).max(5),
  template: z.object({
    reason: z.string(),
    recommended: z.string(),
    options: z.array(
      z.object({
        slug: z.string(),
        title: z.string(),
        blurb: z.string(),
        includes: z.array(z.string())
      })
    )
  }).optional()
});
var offerPrdToolSchema = z.object({
  reason: z.string()
});
var reviseDesignToolSchema = z.object({
  instruction: z.string(),
  pageIds: z.array(z.string()),
  remember: z.object({
    decisions: z.array(
      z.object({
        reason: z.string(),
        text: z.string()
      })
    )
  }).optional()
});
var reconcileOpSchema = z.object({
  op: z.enum(["add", "update", "remove"]),
  targetId: z.string().optional(),
  summary: z.string(),
  payload: z.record(z.unknown()).optional()
});

// packages/shared/src/tokens.ts
var DEFAULT_DESIGN_TOKENS = [
  // color (20)
  { name: "--color-canvas", type: "color", value: "#f4f6f3" },
  { name: "--color-surface", type: "color", value: "#ffffff" },
  { name: "--color-surface-muted", type: "color", value: "#f0f3ee" },
  { name: "--color-border", type: "color", value: "#dfe5db" },
  { name: "--color-border-strong", type: "color", value: "#c3cdbd" },
  { name: "--color-text", type: "color", value: "#16211a" },
  { name: "--color-text-muted", type: "color", value: "#5d6b60" },
  { name: "--color-primary", type: "color", value: "#166534" },
  { name: "--color-primary-hover", type: "color", value: "#14532d" },
  { name: "--color-primary-soft", type: "color", value: "#e3f0e6" },
  { name: "--color-on-primary", type: "color", value: "#ffffff" },
  { name: "--color-success", type: "color", value: "#1c6b3f" },
  { name: "--color-success-soft", type: "color", value: "#e3f0e6" },
  { name: "--color-danger", type: "color", value: "#b0362d" },
  { name: "--color-danger-soft", type: "color", value: "#fbe9e6" },
  { name: "--color-warning", type: "color", value: "#8a5a07" },
  { name: "--color-warning-soft", type: "color", value: "#fdf1d8" },
  { name: "--color-chart-income", type: "color", value: "#2f9e63" },
  { name: "--color-chart-expense", type: "color", value: "#d1603d" },
  { name: "--color-focus", type: "color", value: "#166534" },
  // fontFamily (2)
  { name: "--font-body", type: "fontFamily", value: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { name: "--font-display", type: "fontFamily", value: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif" },
  // fontSize (9)
  { name: "--text-heading-lg", type: "fontSize", value: "28px" },
  { name: "--text-heading-md", type: "fontSize", value: "20px" },
  { name: "--text-heading-sm", type: "fontSize", value: "16px" },
  { name: "--text-body-lg", type: "fontSize", value: "16px" },
  { name: "--text-body-md", type: "fontSize", value: "15px" },
  { name: "--text-body-sm", type: "fontSize", value: "13px" },
  { name: "--text-label-md", type: "fontSize", value: "13px" },
  { name: "--text-caption", type: "fontSize", value: "12px" },
  { name: "--text-display", type: "fontSize", value: "40px" },
  // fontWeight (5)
  { name: "--weight-regular", type: "fontWeight", value: "400" },
  { name: "--weight-medium", type: "fontWeight", value: "500" },
  { name: "--weight-semibold", type: "fontWeight", value: "600" },
  { name: "--weight-bold", type: "fontWeight", value: "700" },
  { name: "--weight-extrabold", type: "fontWeight", value: "800" },
  // lineHeight (3)
  { name: "--leading-tight", type: "lineHeight", value: "1.2" },
  { name: "--leading-normal", type: "lineHeight", value: "1.5" },
  { name: "--leading-display", type: "lineHeight", value: "1.1" },
  // spacing (8)
  { name: "--space-1", type: "spacing", value: "4px" },
  { name: "--space-2", type: "spacing", value: "8px" },
  { name: "--space-3", type: "spacing", value: "12px" },
  { name: "--space-4", type: "spacing", value: "16px" },
  { name: "--space-5", type: "spacing", value: "20px" },
  { name: "--space-6", type: "spacing", value: "24px" },
  { name: "--space-8", type: "spacing", value: "32px" },
  { name: "--space-10", type: "spacing", value: "40px" },
  // radius (4)
  { name: "--radius-sm", type: "radius", value: "8px" },
  { name: "--radius-card", type: "radius", value: "14px" },
  { name: "--radius-lg", type: "radius", value: "20px" },
  { name: "--radius-pill", type: "radius", value: "999px" },
  // breakpoint (2, API-only)
  { name: "--breakpoint-tablet", type: "breakpoint", value: "640px" },
  { name: "--breakpoint-desktop", type: "breakpoint", value: "1024px" },
  // container (1, API-only)
  { name: "--container-content", type: "container", value: "1200px" }
];
function renderTokensCss(tokens) {
  const lines = tokens.map((t) => `  ${t.name}: ${t.value};`);
  return `:root {
${lines.join("\n")}
}
html { font-family: var(--font-body, system-ui, sans-serif); }
button, input, select, textarea { font: inherit; }
`;
}
function applyTokenDeltas(current, deltas) {
  const map = new Map(current.map((t) => [t.name, { ...t }]));
  for (const delta of deltas) {
    map.set(delta.name, { ...delta });
  }
  return Array.from(map.values());
}

// apps/api/src/db/repositories.ts
import { randomUUID as randomUUID2 } from "node:crypto";
function asJson(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  return raw;
}
function asIso(val) {
  if (val instanceof Date) return val.toISOString();
  return String(val ?? (/* @__PURE__ */ new Date()).toISOString());
}
var PlanRepository = class {
  constructor(db = getDb()) {
    this.db = db;
  }
  db;
  mapPlan(row) {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      workspaceId: String(row.workspace_id),
      workspaceName: String(row.workspace_name),
      title: String(row.title),
      idea: String(row.idea),
      language: String(row.language),
      techStack: asJson(row.tech_stack_json, {
        frontend: "react-vite",
        backend: "hono",
        database: "postgresql",
        deployment: "docker"
      }),
      extras: asJson(row.extras_json, []),
      questionAnswers: asJson(row.question_answers_json, { questions: [], answers: {} }),
      chatSummary: row.chat_summary ?? null,
      chatSummaryUpToPosition: Number(row.chat_summary_up_to_position || 0),
      prdSummary: row.prd_summary ?? null,
      prdSummaryVersion: row.prd_summary_version == null ? null : Number(row.prd_summary_version),
      syncState: asJson(row.sync_state_json, {}),
      step: Number(row.step || 1),
      status: row.status || "draft",
      cycle: Number(row.cycle || 1),
      designFirst: Boolean(row.design_first),
      agentContextMode: String(row.agent_context_mode || "mirage"),
      promptCopied: Boolean(row.prompt_copied),
      starterTemplate: asJson(row.starter_template_json, null),
      hasDesainProject: Boolean(row.has_desain_project),
      createdAt: asIso(row.created_at),
      updatedAt: asIso(row.updated_at)
    };
  }
  async listPlans() {
    const plansRes = await this.db.query(
      `SELECT * FROM plans ORDER BY updated_at DESC`
    );
    const prdsRes = await this.db.query(
      `SELECT DISTINCT plan_id FROM plan_documents WHERE doc_type = 'prd'`
    );
    const tasksRes = await this.db.query(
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
        updatedAt: plan.updatedAt
      };
    });
  }
  async getPlan(id) {
    const res = await this.db.query(`SELECT * FROM plans WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapPlan(res.rows[0]) : null;
  }
  async createPlan(input) {
    const id = randomUUID2();
    const techStack = input.starterTemplate?.techStack ?? {
      frontend: "react-vite",
      backend: "hono",
      database: "postgresql",
      deployment: "docker"
    };
    const res = await this.db.query(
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
        input.designFirst ? 2 : 1
      ]
    );
    return this.mapPlan(res.rows[0]);
  }
  async updatePlan(id, patch) {
    const existing = await this.getPlan(id);
    if (!existing) return null;
    const nextTpl = patch.starterTemplate !== void 0 ? patch.starterTemplate : existing.starterTemplate;
    const res = await this.db.query(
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
        patch.chatSummary !== void 0 ? patch.chatSummary : existing.chatSummary,
        patch.chatSummaryUpToPosition ?? existing.chatSummaryUpToPosition,
        patch.prdSummary !== void 0 ? patch.prdSummary : existing.prdSummary,
        patch.prdSummaryVersion !== void 0 ? patch.prdSummaryVersion : existing.prdSummaryVersion,
        JSON.stringify(patch.syncState ?? existing.syncState),
        id
      ]
    );
    return res.rows[0] ? this.mapPlan(res.rows[0]) : null;
  }
  async getMessages(planId) {
    const res = await this.db.query(
      `SELECT * FROM plan_chat_messages WHERE plan_id = $1 ORDER BY position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      position: Number(r.position),
      role: r.role,
      parts: asJson(r.parts_json, []),
      metadata: asJson(r.metadata_json, {}),
      createdAt: asIso(r.created_at)
    }));
  }
  async appendMessage(planId, msg) {
    const maxRes = await this.db.query(
      `SELECT COALESCE(MAX(position), 0) AS max_pos FROM plan_chat_messages WHERE plan_id = $1`,
      [planId]
    );
    const pos = Number(maxRes.rows[0]?.max_pos || 0) + 1;
    const res = await this.db.query(
      `INSERT INTO plan_chat_messages (id, plan_id, position, role, parts_json, metadata_json)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
       RETURNING created_at`,
      [msg.id, planId, pos, msg.role, JSON.stringify(msg.parts), JSON.stringify(msg.metadata)]
    );
    await this.db.query(`UPDATE plans SET updated_at = now() WHERE id = $1`, [planId]);
    return { ...msg, planId, position: pos, createdAt: asIso(res.rows[0]?.created_at) };
  }
  async getDocuments(planId) {
    const res = await this.db.query(
      `SELECT * FROM plan_documents WHERE plan_id = $1 ORDER BY version DESC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      docType: r.doc_type || "prd",
      version: Number(r.version),
      contentMd: String(r.content_md),
      summary: r.summary ?? null,
      createdBy: r.created_by || "agent",
      changeNote: r.change_note ?? null,
      createdAt: asIso(r.created_at)
    }));
  }
  async savePrdVersion(planId, contentMd, createdBy, changeNote = null) {
    const maxRes = await this.db.query(
      `SELECT COALESCE(MAX(version), 0) AS max_ver FROM plan_documents WHERE plan_id = $1 AND doc_type = 'prd'`,
      [planId]
    );
    const version = Number(maxRes.rows[0]?.max_ver || 0) + 1;
    const id = randomUUID2();
    const summary = contentMd.slice(0, 240).replace(/\s+/g, " ").trim();
    const res = await this.db.query(
      `INSERT INTO plan_documents (id, plan_id, doc_type, version, content_md, summary, created_by, change_note)
       VALUES ($1, $2, 'prd', $3, $4, $5, $6, $7)
       RETURNING created_at`,
      [id, planId, version, contentMd, summary, createdBy, changeNote]
    );
    await this.updatePlan(planId, { prdSummary: summary, prdSummaryVersion: version, status: "active" });
    return {
      id,
      planId,
      docType: "prd",
      version,
      contentMd,
      summary,
      createdBy,
      changeNote,
      createdAt: asIso(res.rows[0]?.created_at)
    };
  }
  async getFeatures(planId) {
    const res = await this.db.query(
      `SELECT * FROM features WHERE plan_id = $1 ORDER BY phase ASC, position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      parentId: r.parent_id ?? null,
      icon: String(r.icon),
      name: String(r.name),
      summary: String(r.summary),
      spec: String(r.spec),
      phase: Number(r.phase),
      source: r.source || "ai",
      status: r.status || "todo",
      isDraft: Boolean(r.is_draft),
      position: Number(r.position),
      priority: r.priority || "medium"
    }));
  }
  async replaceFeatures(planId, items) {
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
  async upsertFeature(planId, f) {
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
  async deleteFeature(id) {
    await this.db.query(`DELETE FROM features WHERE id = $1`, [id]);
  }
  async getTasks(planId) {
    const res = await this.db.query(
      `SELECT * FROM tasks WHERE plan_id = $1 ORDER BY position ASC`,
      [planId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      featureId: r.feature_id ?? null,
      title: String(r.title),
      description: String(r.description),
      prompt: String(r.prompt),
      layer: r.layer || "frontend",
      priority: r.priority || "medium",
      status: r.status || "todo",
      pasted: Boolean(r.pasted),
      position: Number(r.position),
      log: asJson(r.log_json, [])
    }));
  }
  async replaceTasks(planId, items) {
    await this.db.query(`DELETE FROM tasks WHERE plan_id = $1`, [planId]);
    for (const t of items) {
      await this.insertTask(planId, t);
    }
    return this.getTasks(planId);
  }
  async insertTask(planId, t) {
    await this.db.query(
      `INSERT INTO tasks (id, plan_id, feature_id, title, description, prompt, layer, priority, status, pasted, position, log_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
      [t.id, planId, t.featureId, t.title, t.description, t.prompt, t.layer, t.priority, t.status, t.pasted, t.position, JSON.stringify(t.log ?? [])]
    );
  }
  async deleteTask(planId, taskId) {
    await this.db.query(`DELETE FROM tasks WHERE plan_id = $1 AND id = $2`, [planId, taskId]);
  }
  async updateTask(planId, taskId, patch) {
    const existing = (await this.getTasks(planId)).find((t) => t.id === taskId);
    if (!existing) return null;
    const nextLog = patch.logMessage ? [...existing.log, { at: (/* @__PURE__ */ new Date()).toISOString(), message: patch.logMessage, source: "user" }] : existing.log;
    await this.db.query(
      `UPDATE tasks SET status = $1, priority = $2, pasted = $3, title = $4, log_json = $5::jsonb WHERE id = $6 AND plan_id = $7`,
      [patch.status ?? existing.status, patch.priority ?? existing.priority, patch.pasted ?? existing.pasted, patch.title ?? existing.title, JSON.stringify(nextLog), taskId, planId]
    );
    return (await this.getTasks(planId)).find((t) => t.id === taskId) ?? null;
  }
  async bulkUpdateTasks(planId, taskIds, status) {
    let count = 0;
    for (const id of taskIds) {
      const info = await this.db.query(`UPDATE tasks SET status = $1 WHERE id = $2 AND plan_id = $3`, [status, id, planId]);
      count += Number(info.rowCount || 0);
    }
    return count;
  }
  async getOutline(planId) {
    const plan = await this.getPlan(planId);
    if (!plan) return null;
    const docs = (await this.getDocuments(planId)).filter((d) => d.docType === "prd");
    const latestPrd = docs[0] ?? null;
    const features = await this.getFeatures(planId);
    const tasks = await this.getTasks(planId);
    const rootFeatures = features.filter((f) => !f.parentId);
    const subFeatures = features.filter((f) => Boolean(f.parentId));
    const phases = new Set(rootFeatures.map((f) => f.phase));
    let stage = "questions";
    if (plan.designFirst && !latestPrd) stage = "design";
    else if (tasks.length > 0) stage = "tasks";
    else if (features.length > 0) stage = "roadmap";
    else if (latestPrd) stage = "prd";
    return {
      plan: { id: plan.id, title: plan.title, status: plan.status, step: plan.step, cycle: plan.cycle, workspaceId: plan.workspaceId, promptCopied: plan.promptCopied },
      stage,
      canUseTasks: features.length > 0,
      prd: latestPrd ? { version: latestPrd.version, updatedAt: latestPrd.createdAt, headingCount: (latestPrd.contentMd.match(/^#{1,3}\s+/gm) || []).length } : null,
      prdChangedSince: null,
      roadmap: features.length > 0 ? { featureCount: rootFeatures.length, subFeatureCount: subFeatures.length, phaseCount: phases.size } : null,
      build: { state: tasks.length > 0 ? "ready" : "pending", taskCount: tasks.length },
      tasks: tasks.length > 0 ? { total: tasks.length, done: tasks.filter((t) => t.status === "done").length, inProgress: tasks.filter((t) => t.status === "in_progress").length, failed: tasks.filter((t) => t.status === "failed").length } : null,
      currentPhase: phases.size > 0 ? Math.min(...phases) : null
    };
  }
};
var DesignRepository = class {
  constructor(db = getDb()) {
    this.db = db;
  }
  db;
  async getCreditBalance(userId = LOCAL_USER_ID) {
    const res = await this.db.query(
      `SELECT COALESCE(SUM(amount), 0) AS balance FROM credit_ledger WHERE user_id = $1`,
      [userId]
    );
    return Math.round(Number(res.rows[0]?.balance || 0) * 100) / 100;
  }
  async addLedgerEntry(entry) {
    const idem = entry.idempotencyKey ?? `${entry.refType}:${entry.refId}:${entry.entryType}`;
    await this.db.query(
      `INSERT INTO credit_ledger (id, user_id, bucket, entry_type, amount, ref_type, ref_id, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [randomUUID2(), entry.userId ?? LOCAL_USER_ID, entry.bucket, entry.entryType, Math.round(entry.amount * 100) / 100, entry.refType, entry.refId, idem]
    );
  }
  async getProject(planId) {
    const res = await this.db.query(`SELECT * FROM design_projects WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      planId: String(row.plan_id),
      revision: String(row.revision),
      runtime: String(row.runtime),
      presetId: row.preset_id ?? null,
      templateId: row.template_id ?? null,
      viewport: row.viewport || "desktop",
      proposal: asJson(row.proposal_json, null),
      rememberedDecisions: asJson(row.remembered_decisions_json, []),
      updatedAt: asIso(row.updated_at)
    };
  }
  async upsertProject(data) {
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
        data.presetId !== void 0 ? data.presetId : existing?.presetId ?? null,
        data.templateId !== void 0 ? data.templateId : existing?.templateId ?? null,
        data.viewport ?? existing?.viewport ?? "desktop",
        JSON.stringify(data.proposal !== void 0 ? data.proposal : existing?.proposal ?? null),
        JSON.stringify(data.rememberedDecisions ?? existing?.rememberedDecisions ?? [])
      ]
    );
    await this.db.query(`UPDATE plans SET has_desain_project = true, updated_at = now() WHERE id = $1`, [data.planId]);
    return await this.getProject(data.planId);
  }
  async getSystem(planId) {
    const res = await this.db.query(`SELECT * FROM design_systems WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      revision: String(row.revision),
      presetId: row.preset_id ?? null,
      tokens: asJson(row.tokens_json, [])
    };
  }
  async saveSystem(planId, revision, presetId, tokens) {
    await this.db.query(
      `INSERT INTO design_systems (plan_id, revision, preset_id, tokens_json, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, now())
       ON CONFLICT (plan_id) DO UPDATE SET
         revision=EXCLUDED.revision, preset_id=EXCLUDED.preset_id, tokens_json=EXCLUDED.tokens_json, updated_at=now()`,
      [planId, revision, presetId, JSON.stringify(tokens)]
    );
    await this.db.query(`UPDATE design_projects SET revision = $1, preset_id = $2, updated_at = now() WHERE plan_id = $3`, [revision, presetId, planId]);
  }
  async getPages(planId) {
    const res = await this.db.query(`SELECT * FROM design_pages WHERE plan_id = $1 ORDER BY position ASC`, [planId]);
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      route: String(r.route),
      viewportWidth: Number(r.viewport_width),
      viewportHeight: Number(r.viewport_height),
      layoutKey: r.layout_key ?? null,
      sourceJsx: String(r.source_jsx),
      cssText: String(r.css_text),
      html: String(r.html_srcdoc)
    }));
  }
  async savePage(planId, page) {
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
  async getModules(planId) {
    const res = await this.db.query(`SELECT * FROM design_modules WHERE plan_id = $1`, [planId]);
    return res.rows.map((r) => ({ id: String(r.id), kind: String(r.kind), sourceJsx: String(r.source_jsx), cssText: String(r.css_text) }));
  }
  async saveModule(planId, mod) {
    await this.db.query(
      `INSERT INTO design_modules (id, plan_id, kind, source_jsx, css_text)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (plan_id, id) DO UPDATE SET kind=EXCLUDED.kind, source_jsx=EXCLUDED.source_jsx, css_text=EXCLUDED.css_text`,
      [mod.id, planId, mod.kind, mod.sourceJsx, mod.cssText]
    );
  }
  async createRun(planId, run) {
    const res = await this.db.query(
      `INSERT INTO design_runs (id, plan_id, kind, status, pages_json, activity_json, reply, closing_json, error, reserved_credits, spent_credits)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10, $11)
       RETURNING created_at`,
      [run.id, planId, run.kind, run.status, JSON.stringify(run.pages), JSON.stringify(run.activity), run.reply, run.closing ? JSON.stringify(run.closing) : null, run.error, run.reservedCredits, run.spentCredits]
    );
    return { ...run, createdAt: asIso(res.rows[0]?.created_at), completedAt: null };
  }
  async updateRun(id, patch) {
    const res = await this.db.query(`SELECT * FROM design_runs WHERE id = $1`, [id]);
    const row = res.rows[0];
    if (!row) return;
    await this.db.query(
      `UPDATE design_runs SET status=$1, pages_json=$2::jsonb, activity_json=$3::jsonb, reply=$4, closing_json=$5::jsonb, error=$6, spent_credits=$7, completed_at=$8 WHERE id=$9`,
      [
        patch.status ?? String(row.status),
        JSON.stringify(patch.pages ?? asJson(row.pages_json, [])),
        JSON.stringify(patch.activity ?? asJson(row.activity_json, [])),
        patch.reply !== void 0 ? patch.reply : row.reply ?? null,
        patch.closing !== void 0 ? patch.closing ? JSON.stringify(patch.closing) : null : row.closing_json ? JSON.stringify(asJson(row.closing_json, null)) : null,
        patch.error !== void 0 ? patch.error : row.error ?? null,
        patch.spentCredits !== void 0 ? patch.spentCredits : row.spent_credits == null ? null : Number(row.spent_credits),
        patch.completedAt !== void 0 ? patch.completedAt : row.completed_at ? asIso(row.completed_at) : null,
        id
      ]
    );
  }
  async getLatestRun(planId) {
    const res = await this.db.query(
      `SELECT * FROM design_runs WHERE plan_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [planId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      kind: row.kind,
      status: row.status,
      pages: asJson(row.pages_json, []),
      activity: asJson(row.activity_json, []),
      reply: row.reply ?? null,
      closing: asJson(row.closing_json, null),
      error: row.error ?? null,
      reservedCredits: Number(row.reserved_credits),
      spentCredits: row.spent_credits == null ? null : Number(row.spent_credits),
      createdAt: asIso(row.created_at),
      completedAt: row.completed_at ? asIso(row.completed_at) : null
    };
  }
  async getChatItems(planId) {
    const res = await this.db.query(
      `SELECT * FROM design_chat_items WHERE plan_id = $1 ORDER BY ord ASC`,
      [planId]
    );
    return res.rows.map((r) => ({ key: String(r.item_key), ord: Number(r.ord), after: Number(r.after_pos), item: asJson(r.payload_json, { kind: "agent" }) }));
  }
  async appendChatItem(planId, item) {
    const maxRes = await this.db.query(
      `SELECT COALESCE(MAX(ord), 0) AS max_ord FROM design_chat_items WHERE plan_id = $1`,
      [planId]
    );
    const ord = Number(maxRes.rows[0]?.max_ord || 0) + 1;
    const key = randomUUID2();
    await this.db.query(
      `INSERT INTO design_chat_items (item_key, plan_id, ord, after_pos, payload_json) VALUES ($1, $2, $3, 1, $4::jsonb)`,
      [key, planId, ord, JSON.stringify(item)]
    );
    return { key, ord, after: 1, item };
  }
  async getPublish(planId, baseUrl) {
    const res = await this.db.query(`SELECT * FROM published_sites WHERE plan_id = $1`, [planId]);
    const row = res.rows[0];
    if (!row) return null;
    const slug = String(row.slug);
    return {
      slug,
      status: row.status || "offline",
      url: `${baseUrl}/published/${slug}`,
      inGallery: Boolean(row.in_gallery),
      offlineReason: row.offline_reason ?? null,
      publishedAt: row.published_at ? asIso(row.published_at) : null,
      publishedRevision: String(row.published_revision)
    };
  }
  async getPublishedBySlug(slug) {
    const res = await this.db.query(`SELECT * FROM published_sites WHERE slug = $1`, [slug]);
    const row = res.rows[0];
    if (!row) return null;
    return { planId: String(row.plan_id), site: row };
  }
  async upsertPublish(planId, data) {
    await this.db.query(
      `INSERT INTO published_sites (plan_id, slug, status, offline_reason, in_gallery, published_revision, trial_ends_at, published_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (plan_id) DO UPDATE SET
         slug=EXCLUDED.slug, status=EXCLUDED.status, offline_reason=EXCLUDED.offline_reason,
         in_gallery=EXCLUDED.in_gallery, published_revision=EXCLUDED.published_revision,
         trial_ends_at=EXCLUDED.trial_ends_at,
         published_at=CASE WHEN EXCLUDED.status='live' THEN EXCLUDED.published_at ELSE published_sites.published_at END,
         updated_at=now()`,
      [planId, data.slug, data.status, data.offlineReason ?? null, data.inGallery, data.publishedRevision, data.trialEndsAt ?? null, data.status === "live" ? (/* @__PURE__ */ new Date()).toISOString() : null]
    );
  }
  async listGallerySites(baseUrl) {
    const res = await this.db.query(
      `SELECT ps.slug, p.title FROM published_sites ps JOIN plans p ON p.id = ps.plan_id
       WHERE ps.status = 'live' AND ps.in_gallery = true ORDER BY ps.published_at DESC LIMIT 12`
    );
    return res.rows.map((r) => ({ author: "DesainView", name: r.title, slug: r.slug, url: `${baseUrl}/published/${r.slug}`, thumbnailUrl: null }));
  }
  async recordEvent(planId, eventName, payload) {
    const res = await this.db.query(
      `INSERT INTO design_events (plan_id, event_name, payload_json) VALUES ($1, $2, $3::jsonb) RETURNING id`,
      [planId, eventName, JSON.stringify(payload)]
    );
    return Number(res.rows[0]?.id || 0);
  }
  async getLatestEventId(planId) {
    const res = await this.db.query(
      `SELECT COALESCE(MAX(id), 0) AS max_id FROM design_events WHERE plan_id = $1`,
      [planId]
    );
    return Number(res.rows[0]?.max_id || 0);
  }
  async getEventsAfter(planId, lastId) {
    const res = await this.db.query(
      `SELECT id, event_name, payload_json FROM design_events WHERE plan_id = $1 AND id > $2 ORDER BY id ASC`,
      [planId, lastId]
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      event: String(r.event_name),
      data: { ...asJson(r.payload_json, {}), id: String(r.id) }
    }));
  }
};

// apps/api/src/ai/stream-v1.ts
function formatStreamEvent(payload) {
  return `data: ${JSON.stringify(payload)}

`;
}
function createAiStreamResponse(run) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event) => {
        controller.enqueue(encoder.encode(formatStreamEvent(event)));
      };
      try {
        await run(emit);
      } catch (err) {
        emit({ type: "error", errorText: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    }
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "x-vercel-ai-ui-message-stream": "v1",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no"
    }
  });
}

// apps/api/src/ai/provider.ts
var AiNotConfiguredError = class extends Error {
  status = 503;
  code = "AI_NOT_CONFIGURED";
  constructor() {
    super("AI_API_KEY belum diisi di .env. Isi AI_BASE_URL, AI_API_KEY, dan AI_MODEL untuk memakai DesainView.");
  }
};
function requireAiConfig() {
  const cfg = getConfig();
  if (!cfg.aiApiKey) {
    throw new AiNotConfiguredError();
  }
  return cfg;
}
async function callOpenAiCompatible(messages, opts) {
  const cfg = requireAiConfig();
  const started = Date.now();
  const model = !opts?.model || opts.model === "auto" ? cfg.aiModel : opts.model;
  const body = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.35,
    max_tokens: opts?.maxTokens ?? 4096
  };
  if (opts?.jsonMode) {
    body.response_format = { type: "json_object" };
  }
  if (!isSafeHttpUrl(cfg.aiBaseUrl)) {
    throw new Error("AI_BASE_URL harus menggunakan protokol http:// atau https://.");
  }
  const res = await fetch(`${cfg.aiBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.aiApiKey}`
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    throw new Error(`Provider AI mengembalikan HTTP ${res.status}. Periksa AI_BASE_URL, AI_API_KEY, dan AI_MODEL di .env.`);
  }
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content ?? "";
  const finishReason = data.choices?.[0]?.finish_reason;
  const inputTokens = data.usage?.prompt_tokens ?? Math.ceil(JSON.stringify(messages).length / 4);
  const outputTokens = data.usage?.completion_tokens ?? Math.ceil(text.length / 4);
  return {
    text,
    model: data.model ?? model,
    finishReason,
    inputTokens,
    outputTokens,
    costUsd: Number(((inputTokens * 0.14 + outputTokens * 0.28) / 1e6).toFixed(6)),
    durationMs: Date.now() - started
  };
}
async function streamOpenAiCompatible(messages, opts, onDelta) {
  const cfg = requireAiConfig();
  const started = Date.now();
  const model = !opts.model || opts.model === "auto" ? cfg.aiModel : opts.model;
  const res = await fetch(`${cfg.aiBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.aiApiKey}`
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: opts.temperature ?? 0.5,
      max_tokens: opts.maxTokens ?? 4096
    })
  });
  if (!res.ok || !res.body) {
    throw new Error(`Stream provider AI gagal (HTTP ${res.status}). Periksa AI_BASE_URL, AI_API_KEY, dan AI_MODEL.`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let fullText = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === "[DONE]") continue;
      try {
        const chunk = JSON.parse(dataStr);
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.reasoning_content) onDelta({ reasoning: delta.reasoning_content });
        if (delta?.content) {
          fullText += delta.content;
          onDelta({ text: delta.content });
        }
      } catch {
      }
    }
  }
  const inputTokens = Math.ceil(JSON.stringify(messages).length / 4);
  const outputTokens = Math.ceil(fullText.length / 4);
  return {
    text: fullText,
    model,
    inputTokens,
    outputTokens,
    costUsd: Number(((inputTokens * 0.14 + outputTokens * 0.28) / 1e6).toFixed(6)),
    durationMs: Date.now() - started
  };
}
function extractJsonBlock(raw) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}
async function callOpenAiCompatibleJson(messages, opts) {
  const first = await callOpenAiCompatible(messages, { ...opts, jsonMode: true });
  const parsed = extractJsonBlock(first.text);
  if (parsed !== null) return { data: parsed, result: first };
  const retry = await callOpenAiCompatible(
    [
      ...messages,
      { role: "assistant", content: first.text },
      { role: "user", content: "Output sebelumnya bukan JSON valid. Balas HANYA JSON valid tanpa teks tambahan." }
    ],
    { ...opts, jsonMode: true, temperature: 0.1 }
  );
  const parsedRetry = extractJsonBlock(retry.text);
  if (parsedRetry === null) {
    throw new Error("Model AI tidak mengembalikan JSON valid setelah 2 percobaan.");
  }
  return { data: parsedRetry, result: retry };
}

// apps/api/src/ai/pipeline.ts
import { randomUUID as randomUUID3 } from "node:crypto";
async function generateQuickQuestions(plan) {
  const { data, result } = await callOpenAiCompatibleJson([
    {
      role: "system",
      content: `Kamu adalah Senior Product Manager DesainView. Buat tepat 3 pertanyaan klarifikasi singkat bahasa Indonesia untuk memahami ide aplikasi user. Balas HANYA JSON:
{"intro":"kalimat pembuka singkat","questions":[{"question":"...","options":["opsi 1","opsi 2","opsi 3"]}],"templateReason":"alasan singkat rekomendasi starter template"}`
    },
    { role: "user", content: `Judul: ${plan.title}
Ide: ${plan.idea}` }
  ]);
  return { data, result };
}
async function runStage1PrdGenerate(plan) {
  const res = await callOpenAiCompatible(
    [
      {
        role: "system",
        content: `Kamu adalah Senior Product Manager. Tulis PRD lengkap dalam bahasa Indonesia menggunakan TEPAT 7 heading Inggris bernomor berikut:
## 1. Overview
## 2. Requirements
## 3. Core Features
(pecah menjadi ### 3.1 .. ### 3.5)
## 4. User Flow
(sertakan minimal 1 diagram mermaid \`\`\`mermaid flowchart TD ... \`\`\` \u2014 apit label dengan tanda kurung/slash memakai tanda kutip ganda, mis. A["Login (Email)"])
## 5. Architecture
(sertakan minimal 1 diagram mermaid \`\`\`mermaid flowchart LR ... \`\`\` \u2014 apit label dengan tanda kurung/slash memakai tanda kutip ganda)
## 6. Database Schema
(sertakan tabel/kolom inti ringkas dan diagram \`\`\`mermaid erDiagram ... \`\`\` \u2014 WAJIB tutup setiap kurung kurawal } dan blok kode \`\`\`)
## 7. Tech Stack
(ringkas dan padat agar seluruh 7 bagian beserta diagram Mermaid selesai utuh tanpa terpotong)`
      },
      {
        role: "user",
        content: `Judul: ${plan.title}
Ide: ${plan.idea}
Tech Stack: ${JSON.stringify(plan.techStack)}
Jawaban Klarifikasi: ${JSON.stringify(plan.questionAnswers.answers)}`
      }
    ],
    { maxTokens: 8192 }
  );
  return { contentMd: res.text.trim(), model: res.model };
}
async function runStage2And3Roadmap(plan, prdMd) {
  const { data } = await callOpenAiCompatibleJson(
    [
      {
        role: "system",
        content: `Ekstrak 3\u20136 fitur utama dari PRD beserta sub-fiturnya. Balas HANYA JSON:
{"features":[{"name":"...","icon":"layers","phase":1,"priority":"high","summary":"...","subFeatures":[{"name":"...","summary":"...","spec":"### Tujuan\\n...\\n\\n### Selesai bila\\n- ..."}]}]}`
      },
      { role: "user", content: `Proyek: ${plan.title}

${prdMd.slice(0, 7500)}` }
    ],
    { maxTokens: 4096 }
  );
  const out = [];
  let rootPos = 0;
  for (const item of data.features ?? []) {
    const rootId = randomUUID3();
    rootPos += 1;
    out.push({
      id: rootId,
      parentId: null,
      icon: item.icon || "layers",
      name: item.name,
      summary: item.summary,
      spec: `### Tujuan
${item.summary}

### Selesai bila
- Seluruh sub-fitur selesai dan terverifikasi`,
      phase: Math.min(3, Math.max(1, Number(item.phase || 1))),
      source: "ai",
      status: "todo",
      isDraft: false,
      position: rootPos,
      priority: item.priority === "high" || item.priority === "low" ? item.priority : "medium"
    });
    let subPos = 0;
    for (const sub of item.subFeatures ?? []) {
      subPos += 1;
      out.push({
        id: randomUUID3(),
        parentId: rootId,
        icon: "check-square",
        name: sub.name,
        summary: sub.summary,
        spec: sub.spec || `### Tujuan
${sub.summary}`,
        phase: Math.min(3, Math.max(1, Number(item.phase || 1))),
        source: "ai",
        status: "todo",
        isDraft: false,
        position: subPos,
        priority: item.priority === "high" || item.priority === "low" ? item.priority : "medium"
      });
    }
  }
  return out;
}
async function runStage4Tasks(plan, features) {
  const targets = features.filter((f) => Boolean(f.parentId));
  const list = targets.length > 0 ? targets : features;
  const { data } = await callOpenAiCompatibleJson(
    [
      {
        role: "system",
        content: `Pecah daftar sub-fitur menjadi 2\u20133 task teknis per sub-fitur lengkap dengan prompt siap-paste untuk AI coding agent. Balas HANYA JSON:
{"tasks":[{"featureName":"...","layer":"backend|frontend|fullstack|infra","priority":"high|medium|low","title":"...","description":"...","prompt":"# Task: ..."}]}`
      },
      {
        role: "user",
        content: `Proyek: ${plan.title}
Stack: ${JSON.stringify(plan.techStack)}
Sub-fitur:
${list.slice(0, 14).map((f) => `- ${f.name} (Fase ${f.phase}, ${f.priority}): ${f.summary}`).join("\n")}`
      }
    ],
    { maxTokens: 4096 }
  );
  return (data.tasks ?? []).map((t, idx) => {
    const matched = list.find((f) => f.name.toLowerCase().includes(String(t.featureName || "").toLowerCase())) ?? list[0];
    const parent = features.find((p) => p.id === matched?.parentId) ?? matched;
    return {
      id: randomUUID3(),
      featureId: parent?.id ?? null,
      title: t.title,
      description: t.description ?? t.title,
      prompt: t.prompt,
      layer: t.layer && ["frontend", "backend", "fullstack", "infra"].includes(t.layer) ? t.layer : "fullstack",
      priority: t.priority === "high" || t.priority === "low" ? t.priority : "medium",
      status: "todo",
      pasted: false,
      position: idx + 1,
      log: []
    };
  });
}
async function runStage5And6Reconcile(prdContent, existingFeatures, existingTasks) {
  const { data } = await callOpenAiCompatibleJson([
    {
      role: "system",
      content: `Bandingkan PRD terbaru terhadap daftar fitur dan task existing. Kembalikan hanya diff yang diperlukan dalam JSON:
{"featureOps":[{"op":"add|update|remove","targetId":"opsional","name":"...","summary":"...","spec":"...","phase":2,"priority":"medium"}],"taskOps":[{"op":"add|update|remove","targetId":"opsional","featureName":"...","title":"...","layer":"fullstack","priority":"medium","prompt":"# Task: ...","summary":"..."}]}`
    },
    {
      role: "user",
      content: `PRD:
${prdContent.slice(0, 6e3)}

Fitur existing:
${JSON.stringify(existingFeatures.map((f) => ({ id: f.id, name: f.name, summary: f.summary })))}

Task existing:
${JSON.stringify(existingTasks.map((t) => ({ id: t.id, title: t.title, status: t.status })))}`
    }
  ]);
  const featureOps = [];
  const taskOps = [];
  const addedFeatures = [];
  const removedFeatureIds = [];
  const addedTasks = [];
  let nextFeatPos = existingFeatures.length + 1;
  let nextTaskPos = existingTasks.length + 1;
  for (const op of data.featureOps ?? []) {
    if (op.op === "add" && op.name) {
      const fId = randomUUID3();
      addedFeatures.push({
        id: fId,
        parentId: null,
        icon: "sparkles",
        name: op.name,
        summary: op.summary,
        spec: op.spec || `### Tujuan
${op.summary}`,
        phase: Math.min(3, Math.max(1, Number(op.phase || 2))),
        source: "reconcile",
        status: "todo",
        isDraft: false,
        position: nextFeatPos++,
        priority: op.priority ?? "medium"
      });
      featureOps.push({ op: "add", targetId: fId, featureName: op.name, summary: op.summary });
    } else if (op.op === "remove" && op.targetId) {
      removedFeatureIds.push(op.targetId);
      featureOps.push({ op: "remove", targetId: op.targetId, featureName: op.name ?? op.targetId, summary: op.summary });
    } else {
      featureOps.push({ op: op.op, targetId: op.targetId, featureName: op.name ?? "", summary: op.summary });
    }
  }
  for (const op of data.taskOps ?? []) {
    if (op.op === "add" && op.title) {
      const tId = randomUUID3();
      const matched = addedFeatures.find((f) => f.name === op.featureName) ?? existingFeatures.find((f) => f.name === op.featureName);
      addedTasks.push({
        id: tId,
        featureId: matched?.id ?? null,
        title: op.title,
        description: op.summary,
        prompt: op.prompt || `# Task: ${op.title}

${op.summary}`,
        layer: op.layer ?? "fullstack",
        priority: op.priority ?? "medium",
        status: "todo",
        pasted: false,
        position: nextTaskPos++,
        log: [{ at: (/* @__PURE__ */ new Date()).toISOString(), message: "Ditambahkan oleh reconcile-task", source: "reconcile" }]
      });
      taskOps.push({ op: "add", targetId: tId, summary: op.summary });
    } else {
      taskOps.push({ op: op.op, targetId: op.targetId, summary: op.summary });
    }
  }
  return { result: { featureOps, taskOps }, addedFeatures, removedFeatureIds, addedTasks };
}
async function runStage7ChatSummary(messages) {
  const res = await callOpenAiCompatible(
    [
      { role: "system", content: "Rangkum inti percakapan produk berikut dalam maksimal 3 kalimat bahasa Indonesia." },
      { role: "user", content: messages.map((m) => `${m.role}: ${m.text}`).join("\n").slice(0, 4e3) }
    ],
    { maxTokens: 256, temperature: 0.2 }
  );
  return res.text.trim();
}
async function generateLiveDesignProposal(plan, viewport) {
  const width = viewport === "mobile" ? 390 : 1440;
  const height = viewport === "mobile" ? 844 : 960;
  const { data } = await callOpenAiCompatibleJson([
    {
      role: "system",
      content: `Kamu adalah Senior UI/UX Designer. Usulkan 4 halaman utama untuk aplikasi user dalam JSON:
{"message":"ringkasan usulan singkat","industry":"saas","pages":[{"id":"dashboard","name":"Dashboard Utama","route":"/","purpose":"...","composition":"...","primaryInteraction":"...","pageType":"dashboard"}]}`
    },
    { role: "user", content: `Judul: ${plan.title}
Ide: ${plan.idea}
Viewport: ${viewport}` }
  ]);
  const pages = (data.pages ?? []).slice(0, 6).map((p, i) => ({
    id: p.id.toLowerCase().replace(/[^a-z0-9-]/g, "") || `page-${i + 1}`,
    name: p.name,
    route: p.route.startsWith("/") ? p.route : `/${p.route}`,
    viewport: { width, height },
    purpose: p.purpose,
    composition: p.composition,
    primaryInteraction: p.primaryInteraction,
    selected: i === 0,
    pageType: p.pageType || "dashboard",
    referenceIds: []
  }));
  return {
    projectName: plan.title,
    message: data.message,
    templateIds: [],
    industry: data.industry || "saas",
    pages
  };
}
function isCompleteHtmlDocument(html) {
  const lower = html.toLowerCase();
  return lower.includes("<body") && lower.includes("</body>") && lower.includes("</html>");
}
function stripHtmlFence(raw) {
  return raw.replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/i, "").trim();
}
async function generateLivePageHtml(opts) {
  const cfg = getConfig();
  const baseUserPrompt = `Proyek: ${opts.plan.title}
Ide: ${opts.plan.idea}
Tujuan halaman: ${opts.page.purpose}
Komposisi: ${opts.page.composition}
Interaksi utama: ${opts.page.primaryInteraction}
Keputusan desain sebelumnya: ${opts.rememberedDecisions.join("; ") || "-"}
Instruksi revisi: ${opts.instruction || "Generasi awal."}`;
  const first = await callOpenAiCompatible(
    [
      {
        role: "system",
        content: `Kamu adalah frontend designer ahli. Buat SATU dokumen HTML lengkap self-contained (<!doctype html> ... </html>) untuk halaman "${opts.page.name}" (${opts.page.route}).
Aturan ketat:
- Wajib menyisipkan blok <style> berisi token CSS berikut dan memakai CSS variable tersebut:
${opts.tokensCss}
- Tulis CSS RINGKAS (maksimal 90 baris di luar :root) agar output pasti memuat <body> lengkap, konten visual utama, dan script interaksi sampai tag penutup </body></html> tanpa terpotong.
- Gunakan desain terang bersih, modern, rapi, dan responsif dengan interaksi JS ringan (modal/drawer/filter) murni client-side.
- Jangan panggil fetch/API eksternal dan jangan pakai markdown fence.`
      },
      { role: "user", content: baseUserPrompt }
    ],
    { model: cfg.aiDesignModel, maxTokens: 8192, temperature: 0.35 }
  );
  let html = stripHtmlFence(first.text);
  if (first.finishReason !== "length" && isCompleteHtmlDocument(html)) {
    return html;
  }
  const retry = await callOpenAiCompatible(
    [
      {
        role: "system",
        content: `Buat SATU dokumen HTML lengkap & RINGKAS (<!doctype html> ... </body></html>) untuk halaman "${opts.page.name}" (${opts.page.route}).
Aturan wajib:
- CSS kustom maksimal 55 baris (tulis satu baris per rule) supaya <body>, konten utama (KPI/tabel/kartu/tombol), dan <script> interaksi selesai 100% sampai </html>.
- Gunakan token CSS ini di :root:
${opts.tokensCss}
- Jangan pakai markdown fence dan jangan panggil fetch/API eksternal.`
      },
      { role: "user", content: baseUserPrompt }
    ],
    { model: cfg.aiDesignModel, maxTokens: 8192, temperature: 0.2 }
  );
  html = stripHtmlFence(retry.text);
  if (!isCompleteHtmlDocument(html)) {
    if (!html.toLowerCase().includes("<body")) {
      throw new Error("Output desain dari model AI terpotong sebelum <body>. Silakan coba generate ulang atau pilih model lain.");
    }
    if (!html.toLowerCase().includes("</body>")) html += "\n</body>";
    if (!html.toLowerCase().includes("</html>")) html += "\n</html>";
  }
  return html;
}

// apps/api/src/design/compiler.ts
import { createHash as createHash2 } from "node:crypto";
function computeRevisionHash(parts) {
  const hash = createHash2("sha256").update(parts.join("::")).digest("hex").slice(0, 16);
  return `sha256-${hash}`;
}
function slugify(input) {
  return input.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 32).replace(/-+$/, "") || "proyek-desainview";
}
function buildPrototypeSystemCss(pageIds, layoutId) {
  const scopes = pageIds.map(
    (id) => `@scope ([data-page-content="${id}"]) {
  :where(.text-heading-lg) { font-family: var(--font-display); font-size: var(--text-heading-lg); font-weight: var(--weight-extrabold); line-height: var(--leading-tight); letter-spacing: -0.025em; }
  :where(.text-heading-md) { font-family: var(--font-display); font-size: var(--text-heading-md); font-weight: var(--weight-bold); line-height: var(--leading-tight); }
  :where(.text-body-sm) { font-size: var(--text-body-sm); line-height: var(--leading-normal); color: var(--color-text-muted); }
  [hidden], dialog:not([open]) { display: none !important; }
}`
  ).join("\n\n");
  return `/* Generated by DesainView (react-jsx@1) */
html, body { margin: 0; padding: 0; background: var(--color-canvas); color: var(--color-text); }
* { box-sizing: border-box; }
iconify-icon { display: inline-block; flex: none; height: 1em; width: 1em; }

${scopes}

[data-layout-system="${layoutId}"] {
  --dpai-layout-max: var(--container-content, 1200px);
  --dpai-layout-padding: var(--space-6, 24px);
  min-width: 0;
}
[data-layout-system="${layoutId}"] [data-layout-container] {
  width: 100%; max-width: var(--dpai-layout-max); margin-inline: auto; padding: var(--dpai-layout-padding);
  container: dpai-layout / inline-size;
}
`;
}
function buildLayoutModuleJsx(appTitle, pages) {
  const navEntries = pages.map(
    (p, idx) => `  { href: '#${p.route}', label: ${JSON.stringify(p.name)}, icon: ${JSON.stringify(
      idx === 0 ? "lucide:layout-dashboard" : idx === 1 ? "lucide:plus-circle" : idx === 2 ? "lucide:history" : "lucide:file-text"
    )}, route: ${JSON.stringify(p.route)} },`
  ).join("\n");
  const css = `.dv-shell { display: grid; grid-template-columns: 240px minmax(0, 1fr); min-height: 100vh; }
.dv-shell__nav-link { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-sm); color: var(--color-text-muted); text-decoration: none; font-size: var(--text-body-sm); font-weight: var(--weight-medium); }
.dv-shell__nav-link:hover { background: var(--color-surface-muted); color: var(--color-text); }
.dv-shell__nav-link[aria-current="page"] { background: var(--color-primary-soft); color: var(--color-primary); font-weight: var(--weight-bold); }
@media (max-width: 900px) { .dv-shell { grid-template-columns: 1fr; } .dv-shell__aside { display: none; } }`;
  const sourceJsx = `export const fonts = [
  'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap',
]
export const geometry = {}
export const css = ${JSON.stringify(css)}

const NAV = [
${navEntries}
]

export default function Layout({ children, route }) {
  return (
    <div className="dv-shell" style={{ background: 'var(--color-canvas)', color: 'var(--color-text)', fontFamily: 'var(--font-body)' }}>
      <aside className="dv-shell__aside" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', padding: 'var(--space-6) var(--space-4)', background: 'var(--color-surface)', borderRight: '1px solid var(--color-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 38, height: 38, borderRadius: 'var(--radius-sm)', background: 'var(--color-primary)', color: 'var(--color-on-primary)' }}>
            <iconify-icon icon="lucide:sparkles"></iconify-icon>
          </span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 'var(--text-heading-sm)' }}>${appTitle.replace(/[<>&]/g, "")}</div>
            <div style={{ fontSize: 'var(--text-caption)', color: 'var(--color-text-muted)' }}>DesainView Prototype</div>
          </div>
        </div>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {NAV.map(item => (
            <a key={item.route} href={item.href} className="dv-shell__nav-link" aria-current={route === item.route ? 'page' : undefined}>
              <iconify-icon icon={item.icon}></iconify-icon>
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </aside>
      <main style={{ minWidth: 0 }}>{children}</main>
    </div>
  )
}
`;
  return { sourceJsx, css };
}
function buildPageModuleJsx(page, appTitle, extraChips = []) {
  const css = `.dv-card { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-card); padding: var(--space-5); }
.dv-btn-primary { background: var(--color-primary); color: var(--color-on-primary); border: none; border-radius: var(--radius-sm); padding: 10px 16px; font-weight: 700; cursor: pointer; }
.dv-btn-primary:hover { background: var(--color-primary-hover); }
.dv-chip { display: inline-flex; flex-direction: column; padding: 6px 12px; border-radius: var(--radius-pill); background: var(--color-surface-muted); border: 1px solid var(--color-border); font-size: 12px; }
.dv-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-4); }`;
  const sourceJsx = `import { useState } from 'react'

export const fonts = [
  'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap',
]
export const css = ${JSON.stringify(css)}

export default function Page() {
  const [modalOpen, setModalOpen] = useState(false)
  const [items, setItems] = useState([
    { id: 1, title: 'Transaksi Pagi', cat: 'Penjualan', amount: '+Rp 245.000', positive: true },
    { id: 2, title: 'Belanja Stok Bahan', cat: 'Operasional', amount: '-Rp 85.000', positive: false },
    { id: 3, title: 'Pesanan Siang', cat: 'Penjualan', amount: '+Rp 320.000', positive: true },
  ])
  const [draft, setDraft] = useState('')
  const chips = ${JSON.stringify(extraChips)}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
        <div>
          <h1 className="text-heading-lg" style={{ margin: 0 }}>${page.name.replace(/[<>&]/g, "")}</h1>
          <p className="text-body-sm" style={{ margin: '4px 0 0' }}>${page.purpose.replace(/[<>&]/g, "")}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {chips.map((c, i) => (
            <span key={i} className="dv-chip"><strong>{c}</strong></span>
          ))}
          <button className="dv-btn-primary" onClick={() => setModalOpen(true)}>+ Aksi Cepat</button>
        </div>
      </div>

      <div className="dv-kpi-grid">
        <div className="dv-card"><div className="text-body-sm">Saldo Hari Ini</div><div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-primary)', marginTop: 4 }}>Rp 480.000</div></div>
        <div className="dv-card"><div className="text-body-sm">Total Masuk</div><div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-success)', marginTop: 4 }}>Rp 565.000</div></div>
        <div className="dv-card"><div className="text-body-sm">Total Keluar</div><div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-danger)', marginTop: 4 }}>Rp 85.000</div></div>
        <div className="dv-card"><div className="text-body-sm">Jumlah Aktivitas</div><div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{items.length}</div></div>
      </div>

      <div className="dv-card">
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Aktivitas Terbaru \u2014 ${appTitle.replace(/[<>&]/g, "")}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map(it => (
            <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface-muted)' }}>
              <div><strong>{it.title}</strong><div className="text-body-sm">{it.cat}</div></div>
              <strong style={{ color: it.positive ? 'var(--color-success)' : 'var(--color-danger)' }}>{it.amount}</strong>
            </div>
          ))}
        </div>
      </div>

      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'grid', placeItems: 'center', padding: 16 }}>
          <div className="dv-card" style={{ width: 'min(420px, 100%)' }}>
            <h3 style={{ marginTop: 0 }}>Tambah Catatan Cepat</h3>
            <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Contoh: Penjualan sore" style={{ width: '100%', padding: 10, borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-strong)', marginBottom: 12 }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setModalOpen(false)} style={{ padding: '8px 14px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: 'var(--color-surface)', cursor: 'pointer' }}>Batal</button>
              <button className="dv-btn-primary" onClick={() => { if (draft.trim()) setItems([{ id: Date.now(), title: draft.trim(), cat: 'Baru', amount: '+Rp 50.000', positive: true }, ...items]); setDraft(''); setModalOpen(false) }}>Simpan</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
`;
  return { sourceJsx, css };
}

// apps/api/src/design/zip-exporter.ts
import { strToU8, zipSync } from "fflate";
function buildDesignZip(opts) {
  const rootSlug = slugify(opts.plan.title);
  const layoutMod = opts.modules.find((m) => m.kind === "layout");
  const layoutId = layoutMod?.id ?? `${rootSlug}-shell`;
  const imports = opts.pages.map((p) => {
    const sym = "Page" + p.id.replace(/[^a-zA-Z0-9]/g, "_");
    return `import * as ${sym} from './pages/${p.id}.page.jsx'`;
  }).join("\n");
  const layoutImport = layoutMod ? `import * as LayoutMain from './layouts/${layoutMod.id}.layout.jsx'` : "";
  const pagesArray = opts.pages.map((p) => {
    const sym = "Page" + p.id.replace(/[^a-zA-Z0-9]/g, "_");
    const layoutEntry = layoutMod ? `, layout: { id: ${JSON.stringify(layoutMod.id)}, module: LayoutMain }` : "";
    return `  { id: ${JSON.stringify(p.id)}, name: ${JSON.stringify(p.name)}, route: ${JSON.stringify(p.route)}, module: ${sym}${layoutEntry} },`;
  }).join("\n");
  const mainJsx = `// Generated by DesainView (react-jsx@1).
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/prototype-system.css'
${imports}
${layoutImport}

const PAGES = [
${pagesArray}
]
const SHARED_MODULES = [${layoutMod ? "LayoutMain" : ""}]

function installStyles() {
  const css = [
    ...SHARED_MODULES.map(m => m.css ?? ''),
    ...PAGES.map(p => p.module.css?.trim() ? \`@scope ([data-page-content="\${p.id}"]) {
\${p.module.css}
}\` : ''),
  ].filter(Boolean).join('\\n\\n')
  const style = document.createElement('style')
  style.dataset.prototypeModules = ''
  style.textContent = css
  document.head.append(style)
  const fonts = new Set([...SHARED_MODULES, ...PAGES.map(p => p.module)].flatMap(m => m.fonts ?? []))
  for (const href of fonts) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    document.head.append(link)
  }
}

function currentRoute() {
  return window.location.hash.replace(/^#/, '').split('?')[0] || '/'
}

function App() {
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    const onHash = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const page = PAGES.find(e => e.route === route) ?? PAGES[0]
  const Page = page.module.default
  const content = <div data-page-content={page.id} style={{ display: 'contents' }}><Page /></div>
  if (!page.layout) return content
  const Layout = page.layout.module.default
  return (
    <div data-layout-system={page.layout.id}>
      <Layout title={page.name} route={page.route} pageId={page.id}>
        <div data-layout-container="">{content}</div>
      </Layout>
    </div>
  )
}

installStyles()
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
`;
  const files = {
    [`${rootSlug}/package.json`]: strToU8(
      JSON.stringify(
        {
          name: rootSlug,
          private: true,
          version: "0.0.0",
          type: "module",
          scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
          dependencies: { react: "^19.2.0", "react-dom": "^19.2.0" },
          devDependencies: { "@vitejs/plugin-react": "^4.3.4", vite: "^6.1.0" }
        },
        null,
        2
      )
    ),
    [`${rootSlug}/vite.config.js`]: strToU8(
      `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({ plugins: [react()] })
`
    ),
    [`${rootSlug}/index.html`]: strToU8(`<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${opts.plan.title} \u2014 DesainView Prototype</title>
    <script crossorigin="anonymous" defer integrity="sha384-Hj2pe/JEGitdWiVWNPuXWhAdYtdM+ZO+s0KuZHaAk1oAbeAtNas7R6hKlmbInTM4" src="https://code.iconify.design/iconify-icon/3.0.0/iconify-icon.min.js"></script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`),
    [`${rootSlug}/README.md`]: strToU8(`# ${opts.plan.title}

React app exported from DesainView (\`react-jsx@1\`).

\`\`\`bash
npm install
npm run dev
\`\`\`

Pages (hash routes):
${opts.pages.map((p) => `- \`#${p.route}\` ${p.name} (\`src/pages/${p.id}.page.jsx\`)`).join("\n")}
`),
    [`${rootSlug}/src/main.jsx`]: strToU8(mainJsx),
    [`${rootSlug}/src/styles/tokens.css`]: strToU8(renderTokensCss(opts.tokens)),
    [`${rootSlug}/src/styles/prototype-system.css`]: strToU8(
      buildPrototypeSystemCss(
        opts.pages.map((p) => p.id),
        layoutId
      )
    )
  };
  for (const mod of opts.modules) {
    files[`${rootSlug}/src/layouts/${mod.id}.layout.jsx`] = strToU8(mod.sourceJsx);
  }
  for (const page of opts.pages) {
    files[`${rootSlug}/src/pages/${page.id}.page.jsx`] = strToU8(page.sourceJsx);
  }
  return zipSync(files, { level: 6 });
}
function buildPrdBundleZip(opts) {
  const rootSlug = slugify(opts.plan.title);
  const files = {
    [`${rootSlug}/PRD.md`]: strToU8(opts.prd?.contentMd ?? `# PRD \u2014 ${opts.plan.title}

Belum ada PRD.
`),
    [`${rootSlug}/ROADMAP.md`]: strToU8(
      `# Roadmap \u2014 ${opts.plan.title}

` + opts.features.filter((f) => !f.parentId).map((f, i) => `## ${i + 1}. ${f.name} (Fase ${f.phase} \xB7 ${f.priority})
${f.summary}
`).join("\n")
    ),
    [`${rootSlug}/tasks/tasks.json`]: strToU8(JSON.stringify({ planId: opts.plan.id, tasks: opts.tasks }, null, 2)),
    [`${rootSlug}/tasks/TASKS.md`]: strToU8(
      `# Daftar Task \u2014 ${opts.plan.title}

` + opts.tasks.map(
        (t, idx) => `## ${idx + 1}. [${t.status === "done" ? "x" : " "}] ${t.title}
- Layer: \`${t.layer}\` | Prioritas: \`${t.priority}\`

\`\`\`markdown
${t.prompt}
\`\`\`
`
      ).join("\n")
    ),
    [`${rootSlug}/AGENTS.md`]: strToU8(
      `# AGENTS.md \u2014 ${opts.plan.title}

Baca \`PRD.md\`, \`ROADMAP.md\`, dan \`tasks/TASKS.md\` secara berurutan sebelum mulai menulis kode.
`
    )
  };
  opts.features.filter((f) => !f.parentId).forEach((f, idx) => {
    const fName = `${String(idx + 1).padStart(2, "0")}-${slugify(f.name)}.md`;
    const subs = opts.features.filter((s) => s.parentId === f.id);
    files[`${rootSlug}/features/${fName}`] = strToU8(
      `# ${f.name}

${f.spec}

## Sub-Fitur
` + subs.map((s) => `### ${s.name}
${s.spec}
`).join("\n")
    );
  });
  return zipSync(files, { level: 6 });
}

// apps/api/src/routes/plans.ts
var planRoutes = new Hono2();
function aiErrorResponse(c, err) {
  if (err instanceof AiNotConfiguredError) {
    return c.json({ error: err.message, code: err.code }, 503);
  }
  return c.json({ error: err instanceof Error ? err.message : "Terjadi kesalahan server AI." }, 502);
}
planRoutes.get("/list", async (c) => {
  const repo = new PlanRepository();
  return c.json({ plans: await repo.listPlans() });
});
planRoutes.post("/create", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createPlanSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const title = parsed.data.title ?? (parsed.data.idea.replace(/^(buatkan|bikin|buat)\s+(aplikasi|website|web|sistem)?\s*/i, "").split(/[.,\n]/)[0].trim().slice(0, 48) || "Proyek Baru");
  const tpl = parsed.data.templateId ? STARTER_TEMPLATES.find((t) => t.id === parsed.data.templateId || t.slug === parsed.data.templateId) ?? null : null;
  const plan = await repo.createPlan({
    title,
    idea: parsed.data.idea,
    designFirst: parsed.data.designFirst,
    starterTemplate: tpl
  });
  if (!parsed.data.designFirst) {
    await repo.appendMessage(plan.id, {
      id: randomUUID4(),
      role: "user",
      parts: [{ type: "text", text: parsed.data.idea }],
      metadata: {}
    });
  }
  return c.json({ planId: plan.id });
});
planRoutes.get("/:id", async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param("id");
  const plan = await repo.getPlan(id);
  if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
  return c.json({
    plan,
    documents: await repo.getDocuments(id),
    chatMessages: await repo.getMessages(id),
    features: await repo.getFeatures(id),
    tasks: await repo.getTasks(id),
    attachments: []
  });
});
planRoutes.patch("/:id", async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = patchPlanSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const tpl = parsed.data.starterTemplateSlug !== void 0 ? parsed.data.starterTemplateSlug ? STARTER_TEMPLATES.find((t) => t.slug === parsed.data.starterTemplateSlug) ?? null : null : void 0;
  const updated = await repo.updatePlan(id, {
    title: parsed.data.title,
    step: parsed.data.step,
    promptCopied: parsed.data.promptCopied,
    questionAnswers: parsed.data.questionAnswers,
    starterTemplate: tpl
  });
  if (!updated) return c.json({ error: "Plan tidak ditemukan." }, 404);
  return c.json({ ok: true, plan: updated });
});
planRoutes.get("/:id/outline", async (c) => {
  const repo = new PlanRepository();
  const outline = await repo.getOutline(c.req.param("id"));
  if (!outline) return c.json({ error: "Plan tidak ditemukan." }, 404);
  return c.json({ outline });
});
planRoutes.post("/chat", async (c) => {
  try {
    requireAiConfig();
  } catch (err) {
    return aiErrorResponse(c, err);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const plan = await repo.getPlan(parsed.data.planId);
  if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
  const existingMsgs = await repo.getMessages(plan.id);
  const alreadyAsked = existingMsgs.some((m) => m.parts.some((p) => p.type === "tool-ask_quick_questions"));
  const alreadyOffered = existingMsgs.some((m) => m.parts.some((p) => p.type === "tool-offer_prd"));
  const lastMsg = existingMsgs[existingMsgs.length - 1];
  if (!(lastMsg?.role === "user" && lastMsg.parts[0]?.text === parsed.data.message)) {
    await repo.appendMessage(plan.id, {
      id: randomUUID4(),
      role: "user",
      parts: [{ type: "text", text: parsed.data.message }],
      metadata: {}
    });
  }
  if (parsed.data.answers) {
    await repo.updatePlan(plan.id, {
      questionAnswers: {
        questions: plan.questionAnswers.questions,
        answers: { ...plan.questionAnswers.answers, ...parsed.data.answers }
      },
      starterTemplate: parsed.data.starterTemplateSlug ? STARTER_TEMPLATES.find((t) => t.slug === parsed.data.starterTemplateSlug) ?? plan.starterTemplate : plan.starterTemplate
    });
  }
  const assistantMsgId = `msg_${randomUUID4().slice(0, 16)}`;
  const toolCallId = `call_${randomUUID4().slice(0, 20)}`;
  const startedAt = Date.now();
  return createAiStreamResponse(async (emit) => {
    emit({ type: "start", messageId: assistantMsgId });
    emit({ type: "start-step" });
    const parts = [];
    let lastToolName = null;
    let modelUsed = "live";
    let costUsd = 0;
    if (!alreadyAsked && !parsed.data.answers) {
      const { data, result } = await generateQuickQuestions(plan);
      modelUsed = result.model;
      costUsd = result.costUsd;
      emit({ type: "text-start", id: "text-0" });
      emit({ type: "text-delta", id: "text-0", delta: data.intro });
      emit({ type: "text-end", id: "text-0" });
      parts.push({ type: "text", id: "text-0", text: data.intro });
      const toolInput = {
        questions: data.questions.slice(0, 3),
        template: {
          reason: data.templateReason || "Rekomendasi starter untuk mempercepat pengembangan",
          recommended: "desainview-starter",
          options: STARTER_TEMPLATES.filter((t) => t.tier === "free").map((t) => ({
            slug: t.slug,
            title: t.name,
            blurb: t.description,
            includes: t.includes
          }))
        }
      };
      const toolOutput = { ok: true, shown: true, templateStep: true };
      emit({ type: "tool-input-available", toolCallId, toolName: "ask_quick_questions", input: toolInput });
      emit({ type: "tool-output-available", toolCallId, toolName: "ask_quick_questions", output: toolOutput });
      parts.push({ type: "tool-ask_quick_questions", toolCallId, state: "output-available", input: toolInput, output: toolOutput });
      lastToolName = "ask_quick_questions";
      await repo.updatePlan(plan.id, { step: 2, questionAnswers: { questions: toolInput.questions, answers: plan.questionAnswers.answers } });
    } else if (!alreadyOffered && parsed.data.answers) {
      const history = [
        { role: "system", content: `Kamu adalah Senior Product Manager DesainView untuk proyek "${plan.title}". Ringkas jawaban user secara ramah dalam 2\u20133 kalimat bahasa Indonesia, lalu tawarkan untuk membuat PRD lengkap.` },
        { role: "user", content: `Ide: ${plan.idea}
Jawaban: ${JSON.stringify(parsed.data.answers)}` }
      ];
      emit({ type: "text-start", id: "text-0" });
      const res = await streamOpenAiCompatible(history, { model: parsed.data.model }, (delta) => {
        if (delta.reasoning) emit({ type: "reasoning-delta", id: "reasoning-0", delta: delta.reasoning });
        if (delta.text) emit({ type: "text-delta", id: "text-0", delta: delta.text });
      });
      emit({ type: "text-end", id: "text-0" });
      modelUsed = res.model;
      costUsd = res.costUsd;
      parts.push({ type: "text", id: "text-0", text: res.text });
      const toolInput = { reason: "Jawaban klarifikasi sudah lengkap. Siap menulis PRD 7 bagian, Roadmap, dan Task." };
      const toolOutput = { ok: true };
      emit({ type: "tool-input-available", toolCallId, toolName: "offer_prd", input: toolInput });
      emit({ type: "tool-output-available", toolCallId, toolName: "offer_prd", output: toolOutput });
      parts.push({ type: "tool-offer_prd", toolCallId, state: "output-available", input: toolInput, output: toolOutput });
      lastToolName = "offer_prd";
    } else {
      const allMsgs = await repo.getMessages(plan.id);
      const llmMsgs = [
        { role: "system", content: `Kamu adalah asisten produk & arsitek teknis DesainView untuk proyek "${plan.title}".${plan.chatSummary ? `
Ringkasan sebelumnya: ${plan.chatSummary}` : ""}` },
        ...allMsgs.slice(-10).map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.parts.find((p) => p.type === "text")?.text ?? ""
        }))
      ];
      emit({ type: "text-start", id: "text-0" });
      const res = await streamOpenAiCompatible(llmMsgs, { model: parsed.data.model }, (delta) => {
        if (delta.reasoning) emit({ type: "reasoning-delta", id: "reasoning-0", delta: delta.reasoning });
        if (delta.text) emit({ type: "text-delta", id: "text-0", delta: delta.text });
      });
      emit({ type: "text-end", id: "text-0" });
      modelUsed = res.model;
      costUsd = res.costUsd;
      parts.push({ type: "text", id: "text-0", text: res.text });
    }
    const durationMs = Date.now() - startedAt;
    const textOutputChars = parts.filter((p) => p.type === "text").reduce((acc, p) => acc + String(p.text || "").length, 0);
    const metadata = {
      streaming: false,
      model: modelUsed,
      agentRun: {
        finishReason: "stop",
        forcedFinalAnswer: false,
        lastToolName,
        maxToolSteps: 6,
        stepCount: lastToolName ? 2 : 1,
        terminationReason: "completed",
        textOutputChars,
        toolCallCount: lastToolName ? 1 : 0
      },
      usage: {
        cachedInputTokens: 0,
        inputTokens: Math.ceil(plan.idea.length / 4) + 120,
        outputTokens: Math.ceil(textOutputChars / 4) + 40,
        totalTokens: Math.ceil(textOutputChars / 4) + 200,
        costUsd,
        durationMs,
        mirageToolCalls: 0,
        toolCalls: lastToolName ? 1 : 0
      }
    };
    await repo.appendMessage(plan.id, { id: assistantMsgId, role: "assistant", parts, metadata });
    const updatedMsgs = await repo.getMessages(plan.id);
    if (updatedMsgs.length >= 6 && updatedMsgs.length % 4 === 0) {
      const summary = await runStage7ChatSummary(
        updatedMsgs.map((m) => ({ role: m.role, text: m.parts.find((p) => p.type === "text")?.text ?? "" }))
      ).catch(() => null);
      if (summary) await repo.updatePlan(plan.id, { chatSummary: summary, chatSummaryUpToPosition: updatedMsgs.length });
    }
    emit({ type: "finish-step" });
    emit({ type: "finish", messageMetadata: metadata });
  });
});
planRoutes.post("/generate", async (c) => {
  try {
    const { planId } = await c.req.json().catch(() => ({}));
    if (!planId) return c.json({ error: "planId wajib diisi." }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const { contentMd, model } = await runStage1PrdGenerate(plan);
    const doc = await repo.savePrdVersion(plan.id, contentMd, "agent", `Generated by ${model}`);
    await repo.updatePlan(plan.id, { step: 3 });
    return c.json({ document: doc, outline: await repo.getOutline(plan.id) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});
var handleUpdatePrd = async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updatePrdSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const id = c.req.param("id");
  if (!await repo.getPlan(id)) return c.json({ error: "Plan tidak ditemukan." }, 404);
  const doc = await repo.savePrdVersion(id, parsed.data.contentMd, parsed.data.createdBy, parsed.data.changeNote ?? "Perubahan manual");
  return c.json({ document: doc, outline: await repo.getOutline(id) });
};
planRoutes.put("/:id/prd", handleUpdatePrd);
planRoutes.patch("/:id/prd", handleUpdatePrd);
planRoutes.post("/roadmap/generate", async (c) => {
  try {
    const { planId } = await c.req.json().catch(() => ({}));
    if (!planId) return c.json({ error: "planId wajib diisi." }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const latestPrd = (await repo.getDocuments(planId)).find((d) => d.docType === "prd");
    if (!latestPrd) return c.json({ error: "Buat PRD terlebih dahulu." }, 400);
    const generated = await runStage2And3Roadmap(plan, latestPrd.contentMd);
    const features = await repo.replaceFeatures(planId, generated);
    return c.json({ features, outline: await repo.getOutline(planId) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});
planRoutes.post("/tasks/generate", async (c) => {
  try {
    const { planId } = await c.req.json().catch(() => ({}));
    if (!planId) return c.json({ error: "planId wajib diisi." }, 400);
    const repo = new PlanRepository();
    const plan = await repo.getPlan(planId);
    if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const features = await repo.getFeatures(planId);
    if (features.length === 0) return c.json({ error: "Buat Roadmap terlebih dahulu." }, 400);
    const generated = await runStage4Tasks(plan, features);
    const tasks = await repo.replaceTasks(planId, generated);
    await repo.updatePlan(planId, { step: 4 });
    return c.json({ tasks, outline: await repo.getOutline(planId) });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
});
var handleReconcile = async (c) => {
  try {
    const id = c.req.param("id");
    const repo = new PlanRepository();
    if (!await repo.getPlan(id)) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const latestPrd = (await repo.getDocuments(id)).find((d) => d.docType === "prd");
    if (!latestPrd) return c.json({ error: "PRD belum ada." }, 400);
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
      outline: await repo.getOutline(id)
    });
  } catch (err) {
    return aiErrorResponse(c, err);
  }
};
planRoutes.post("/:id/reconcile", handleReconcile);
planRoutes.post("/:id/prd/reconcile", handleReconcile);
planRoutes.patch("/:id/tasks/bulk", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bulkUpdateTasksSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const updated = await repo.bulkUpdateTasks(c.req.param("id"), parsed.data.taskIds, parsed.data.status);
  return c.json({ updated, outline: await repo.getOutline(c.req.param("id")) });
});
planRoutes.patch("/:id/tasks/:taskId", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new PlanRepository();
  const task = await repo.updateTask(c.req.param("id"), c.req.param("taskId"), parsed.data);
  if (!task) return c.json({ error: "Task tidak ditemukan." }, 404);
  return c.json({ task, outline: await repo.getOutline(c.req.param("id")) });
});
planRoutes.get("/:id/export/prd.md", async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param("id");
  const plan = await repo.getPlan(id);
  const prd = (await repo.getDocuments(id)).find((d) => d.docType === "prd");
  if (!plan || !prd) return c.json({ error: "PRD tidak ditemukan." }, 404);
  return new Response(prd.contentMd, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${slugify(plan.title)}-prd.md"`
    }
  });
});
planRoutes.get("/:id/export/bundle.zip", async (c) => {
  const repo = new PlanRepository();
  const id = c.req.param("id");
  const plan = await repo.getPlan(id);
  if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
  const prd = (await repo.getDocuments(id)).find((d) => d.docType === "prd") ?? null;
  const zipBytes = buildPrdBundleZip({
    plan,
    prd,
    features: await repo.getFeatures(id),
    tasks: await repo.getTasks(id)
  });
  return new Response(zipBytes, {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slugify(plan.title)}-bundle.zip"`
    }
  });
});

// apps/api/src/routes/design.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import { Hono as Hono3 } from "hono";

// apps/api/src/design/event-bus.ts
import { EventEmitter } from "node:events";
var emitter = new EventEmitter();
emitter.setMaxListeners(100);
async function emitDesignEvent(planId, event, data, repo = new DesignRepository()) {
  const id = await repo.recordEvent(planId, event, data);
  const full = { id, event, data: { ...data, id: String(id) } };
  emitter.emit(`plan:${planId}`, full);
  return full;
}
function formatSseFrame(id, event, data) {
  return `id: ${id}
event: ${event}
data: ${JSON.stringify(data)}

`;
}
function createDesignStreamResponse(planId, lastEventIdHeader, repo = new DesignRepository(), abortSignal) {
  const encoder = new TextEncoder();
  const hasLastEventId = typeof lastEventIdHeader === "string" && /^\d+$/.test(lastEventIdHeader.trim());
  const parsedLastId = hasLastEventId ? Number(lastEventIdHeader.trim()) : null;
  let cleanup = null;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (id, event, data) => {
        try {
          controller.enqueue(encoder.encode(formatSseFrame(id, event, data)));
        } catch {
        }
      };
      const project = await repo.getProject(planId);
      const revision = project?.revision ?? "sha256-0000000000000000";
      if (parsedLastId !== null) {
        const missed = await repo.getEventsAfter(planId, parsedLastId);
        for (const ev of missed) {
          send(ev.id, ev.event, ev.data);
        }
      } else {
        const cursor = String(await repo.getLatestEventId(planId));
        send(cursor, "design.ready", {
          cursor,
          revision,
          pages: {},
          events: []
        });
      }
      const listener = (payload) => {
        send(payload.id, payload.event, payload.data);
      };
      emitter.on(`plan:${planId}`, listener);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive

`));
        } catch {
          if (cleanup) cleanup();
        }
      }, 25e3);
      heartbeat.unref?.();
      const onAbort = () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
        }
      };
      cleanup = () => {
        clearInterval(heartbeat);
        emitter.off(`plan:${planId}`, listener);
        if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
      };
      if (abortSignal) {
        if (abortSignal.aborted) onAbort();
        else abortSignal.addEventListener("abort", onAbort, { once: true });
      }
    },
    cancel() {
      if (cleanup) cleanup();
    }
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no"
    }
  });
}

// apps/api/src/routes/design.ts
var designCatalogRoutes = new Hono3();
var planDesignRoutes = new Hono3();
function aiErrorResponse2(c, err) {
  if (err instanceof AiNotConfiguredError) return c.json({ error: err.message, code: err.code }, 503);
  return c.json({ error: err instanceof Error ? err.message : "Terjadi kesalahan server AI." }, 502);
}
function seedTokensForPreset(presetId) {
  const preset = DESIGN_SYSTEM_PRESETS.find((p) => p.id === presetId);
  if (!preset) return DEFAULT_DESIGN_TOKENS.map((t) => ({ ...t }));
  return applyTokenDeltas(DEFAULT_DESIGN_TOKENS, [
    { name: "--color-primary", type: "color", value: preset.primaryColor },
    { name: "--color-focus", type: "color", value: preset.primaryColor },
    { name: "--color-canvas", type: "color", value: preset.canvasColor },
    { name: "--color-surface", type: "color", value: preset.surfaceColor },
    { name: "--color-text", type: "color", value: preset.textColor },
    { name: "--font-body", type: "fontFamily", value: preset.fontFamily },
    { name: "--font-display", type: "fontFamily", value: preset.fontFamily }
  ]);
}
function replaceRootTokensInHtml(html, tokens) {
  const css = renderTokensCss(tokens);
  if (/:root\s*\{[\s\S]*?\}/.test(html)) {
    return html.replace(/:root\s*\{[\s\S]*?\}/, css.split("html {")[0].trim());
  }
  return html.replace("</head>", `<style>${css}</style></head>`);
}
designCatalogRoutes.get("/catalog", (c) => c.json({ templates: DESIGN_TEMPLATES, systems: DESIGN_SYSTEM_PRESETS }));
designCatalogRoutes.get("/references", (c) => c.json({ references: DESIGN_REFERENCES }));
designCatalogRoutes.get("/access", async (c) => {
  const repo = new DesignRepository();
  const remaining = await repo.getCreditBalance();
  return c.json({ allowed: true, freePage: true, freeCredits: remaining, credits: { allowance: 500, remaining, expiresAt: null }, offer: null, offers: [] });
});
designCatalogRoutes.get("/gallery", async (c) => {
  const repo = new DesignRepository();
  const cfg = getConfig();
  return c.json({ galleryUrl: `${cfg.publicBaseUrl}/published`, sites: await repo.listGallerySites(cfg.publicBaseUrl) });
});
planDesignRoutes.get("/:id/design/stream", (c) => {
  return createDesignStreamResponse(c.req.param("id"), c.req.header("last-event-id"), void 0, c.req.raw.signal);
});
planDesignRoutes.post("/:id/design/proposal", async (c) => {
  try {
    const planId = c.req.param("id");
    const planRepo = new PlanRepository();
    const designRepo = new DesignRepository();
    const plan = await planRepo.getPlan(planId);
    if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const body = await c.req.json().catch(() => ({}));
    const viewport = body.viewport === "mobile" ? "mobile" : "desktop";
    const proposal = await generateLiveDesignProposal(plan, viewport);
    const tokens = seedTokensForPreset(body.presetId);
    const revision = computeRevisionHash([JSON.stringify(tokens), proposal.projectName, "proposal"]);
    await designRepo.upsertProject({ planId, revision, presetId: body.presetId ?? "sunlit-ledger", viewport, proposal });
    await designRepo.saveSystem(planId, revision, body.presetId ?? "sunlit-ledger", tokens);
    await designRepo.addLedgerEntry({ bucket: "design_free", entryType: "settle", amount: -1.43, refType: "design_proposal", refId: planId });
    await designRepo.appendChatItem(planId, { kind: "agent", text: proposal.message, credits: 1.43 });
    return c.json({ proposal });
  } catch (err) {
    return aiErrorResponse2(c, err);
  }
});
planDesignRoutes.get("/:id/design/chat", async (c) => {
  const repo = new DesignRepository();
  return c.json({ items: await repo.getChatItems(c.req.param("id")) });
});
async function executeDesignRun(planId, input) {
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const plan = await planRepo.getPlan(planId);
  let project = await designRepo.getProject(planId);
  if (!project) {
    const proposal = await generateLiveDesignProposal(plan, "desktop");
    const tokens = DEFAULT_DESIGN_TOKENS.map((t) => ({ ...t }));
    const rev = computeRevisionHash([JSON.stringify(tokens), proposal.projectName]);
    project = await designRepo.upsertProject({ planId, revision: rev, presetId: "sunlit-ledger", proposal });
    await designRepo.saveSystem(planId, rev, "sunlit-ledger", tokens);
  }
  const system = await designRepo.getSystem(planId);
  const proposalPages = project.proposal?.pages ?? [];
  const targetPages = proposalPages.filter((p) => input.pageIds.includes(p.id));
  const pagesToBuild = targetPages.length > 0 ? targetPages : proposalPages.slice(0, 1);
  const runId = randomUUID5();
  const reserved = 100;
  await designRepo.addLedgerEntry({ bucket: "design_free", entryType: "reserve", amount: -reserved, refType: "design_run", refId: runId });
  const activityId = randomUUID5();
  const now = () => (/* @__PURE__ */ new Date()).toISOString();
  await designRepo.createRun(planId, {
    id: runId,
    kind: input.kind,
    status: "running",
    pages: pagesToBuild.map((p) => ({ id: p.id, name: p.name, route: p.route, state: "waiting", purpose: p.purpose })),
    reservedCredits: reserved,
    spentCredits: null,
    error: null,
    reply: null,
    activity: [{ label: "Membaca proyek & memanggil AI", status: "running", at: now() }],
    closing: null
  });
  await emitDesignEvent(
    planId,
    "design.changed",
    { revision: project.revision, pages: {}, activity: { id: activityId, phase: "generating", status: "running", source: "AI", updatedAt: now() } },
    designRepo
  );
  const layoutId = `${slugify(plan.title)}-shell`;
  const layoutMod = buildLayoutModuleJsx(plan.title, pagesToBuild);
  await designRepo.saveModule(planId, { id: layoutId, kind: "layout", sourceJsx: layoutMod.sourceJsx, cssText: layoutMod.css });
  const tokensCss = renderTokensCss(system.tokens);
  const remembered = project.rememberedDecisions.map((d) => d.text);
  for (let i = 0; i < pagesToBuild.length; i++) {
    const p = pagesToBuild[i];
    const html = await generateLivePageHtml({
      plan,
      page: p,
      tokensCss,
      instruction: input.instruction,
      rememberedDecisions: remembered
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
      position: i + 1
    });
  }
  const newRevision = computeRevisionHash([JSON.stringify(system.tokens), JSON.stringify(pagesToBuild.map((p) => p.id)), input.instruction ?? "", String(Date.now())]);
  await designRepo.saveSystem(planId, newRevision, system.presetId, system.tokens);
  await designRepo.upsertProject({ planId, revision: newRevision });
  const spent = input.kind === "revise" ? 6.45 : Number((10.5 + pagesToBuild.length * 1.87).toFixed(2));
  await designRepo.addLedgerEntry({ bucket: "design_free", entryType: "settle", amount: reserved - spent, refType: "design_run", refId: runId });
  const closing = {
    key: `run_${runId}`,
    text: input.kind === "revise" ? `Selesai! Revisi diterapkan ke ${pagesToBuild.length} halaman.` : `Oke, ${pagesToBuild.length} halaman sudah jadi.`
  };
  await designRepo.updateRun(runId, {
    status: "completed",
    spentCredits: spent,
    pages: pagesToBuild.map((p) => ({ id: p.id, name: p.name, route: p.route, state: "done", purpose: p.purpose })),
    activity: [
      { label: "Membaca proyek", status: "completed", at: now() },
      { label: "Menghasilkan kode HTML & token", status: "completed", at: now() },
      { label: "Memeriksa hasil akhir", status: "completed", at: now() }
    ],
    closing,
    completedAt: now()
  });
  await designRepo.appendChatItem(planId, { kind: input.kind === "revise" ? "revision" : "agent", text: closing.text, credits: spent, runId });
  await emitDesignEvent(planId, "design.changed", { revision: newRevision, pages: {} }, designRepo);
  await emitDesignEvent(
    planId,
    "design.changed",
    { revision: newRevision, pages: {}, activity: { id: activityId, phase: "generating", status: "completed", source: "AI", updatedAt: now() } },
    designRepo
  );
  return await designRepo.getLatestRun(planId);
}
planDesignRoutes.post("/:id/design/chat", async (c) => {
  try {
    const planId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = designChatPostSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
    const designRepo = new DesignRepository();
    const project = await designRepo.getProject(planId);
    if (!project) return c.json({ error: "Proyek desain belum dimulai." }, 404);
    await designRepo.appendChatItem(planId, { kind: "user", text: parsed.data.text });
    const pages = await designRepo.getPages(planId);
    const pageIds = parsed.data.pageIds?.length ? parsed.data.pageIds : pages.map((p) => p.id);
    const run = await executeDesignRun(planId, { pageIds: pageIds.length ? pageIds : ["dashboard"], kind: "revise", instruction: parsed.data.text });
    const decisionText = parsed.data.text.slice(0, 48);
    await designRepo.upsertProject({
      planId,
      revision: (await designRepo.getProject(planId)).revision,
      rememberedDecisions: [...project.rememberedDecisions, { reason: "Preferensi revisi user", text: decisionText }]
    });
    return c.json({
      ok: true,
      toolCall: {
        type: "tool-revise_design",
        input: { instruction: parsed.data.text, pageIds, remember: { decisions: [{ reason: "Preferensi revisi user", text: decisionText }] } },
        output: { kind: "revision", ok: true, run }
      },
      run
    });
  } catch (err) {
    return aiErrorResponse2(c, err);
  }
});
planDesignRoutes.post("/:id/design/runs", async (c) => {
  try {
    const planId = c.req.param("id");
    const planRepo = new PlanRepository();
    if (!await planRepo.getPlan(planId)) return c.json({ error: "Plan tidak ditemukan." }, 404);
    const body = await c.req.json().catch(() => null);
    const parsed = startDesignRunSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
    const run = await executeDesignRun(planId, parsed.data);
    return c.json({ run }, 201);
  } catch (err) {
    return aiErrorResponse2(c, err);
  }
});
planDesignRoutes.get("/:id/design/runs/latest", async (c) => {
  const repo = new DesignRepository();
  return c.json({ run: await repo.getLatestRun(c.req.param("id")) });
});
planDesignRoutes.get("/:id/design/project", async (c) => {
  const planId = c.req.param("id");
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
      modules: modules.map((m) => ({ id: m.id, kind: m.kind }))
    }
  });
});
planDesignRoutes.get("/:id/design/system", async (c) => {
  const planId = c.req.param("id");
  const repo = new DesignRepository();
  const system = await repo.getSystem(planId);
  if (!system) {
    return c.json({ system: { revision: computeRevisionHash([JSON.stringify(DEFAULT_DESIGN_TOKENS)]), presetId: "sunlit-ledger", tokens: DEFAULT_DESIGN_TOKENS } });
  }
  return c.json({ system });
});
planDesignRoutes.patch("/:id/design/system", async (c) => {
  const planId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = patchDesignSystemSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const repo = new DesignRepository();
  const project = await repo.getProject(planId);
  const existing = await repo.getSystem(planId) ?? { revision: computeRevisionHash([JSON.stringify(DEFAULT_DESIGN_TOKENS)]), presetId: null, tokens: DEFAULT_DESIGN_TOKENS };
  const oldRev = project?.revision ?? existing.revision;
  const activityId = randomUUID5();
  const now = () => (/* @__PURE__ */ new Date()).toISOString();
  await emitDesignEvent(planId, "design.changed", { revision: oldRev, pages: {}, activity: { id: activityId, phase: "generating", status: "running", source: "AI", updatedAt: now() } }, repo);
  const mergedTokens = applyTokenDeltas(existing.tokens, parsed.data.tokens);
  const newRev = computeRevisionHash([JSON.stringify(mergedTokens)]);
  const nextPreset = parsed.data.presetId !== void 0 ? parsed.data.presetId : existing.presetId;
  await repo.saveSystem(planId, newRev, nextPreset, mergedTokens);
  const pages = await repo.getPages(planId);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    await repo.savePage(planId, { ...p, html: replaceRootTokensInHtml(p.html, mergedTokens), position: i + 1 });
  }
  await emitDesignEvent(planId, "design.changed", { revision: newRev, pages: {} }, repo);
  await emitDesignEvent(planId, "design.changed", { revision: newRev, pages: {}, activity: { id: activityId, phase: "generating", status: "completed", source: "AI", updatedAt: now() } }, repo);
  return c.json({ system: { revision: newRev, presetId: nextPreset, tokens: mergedTokens } });
});
planDesignRoutes.get("/:id/design/publish/check", async (c) => {
  const planId = c.req.param("id");
  const slug = slugify(c.req.query("slug") || "");
  const designRepo = new DesignRepository();
  const existing = await designRepo.getPublishedBySlug(slug);
  const available = slug.length >= 3 && (!existing || existing.planId === planId);
  return c.json({ slug, available, reason: available ? "Tersedia" : "Sudah dipakai atau terlalu pendek." });
});
planDesignRoutes.get("/:id/design/publish", async (c) => {
  const planId = c.req.param("id");
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const plan = await planRepo.getPlan(planId);
  if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
  const project = await designRepo.getProject(planId);
  const site = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  return c.json({
    publish: {
      canPublish: Boolean(project && (await designRepo.getPages(planId)).length > 0),
      blockedReason: project ? null : "Generate minimal 1 halaman desain dulu.",
      currentRevision: project?.revision ?? "sha256-0000000000000000",
      rootDomain: `${cfg.publicBaseUrl}/published`,
      trialEndsAt: null,
      suggestedSlug: slugify(plan.title),
      canShareInGallery: true,
      galleryUrl: `${cfg.publicBaseUrl}/published`,
      site
    }
  });
});
planDesignRoutes.post("/:id/design/publish", async (c) => {
  const planId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = publishSiteSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Payload tidak valid.", issues: parsed.error.issues }, 400);
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const project = await designRepo.getProject(planId);
  if (!project) return c.json({ error: "Desain belum ada." }, 400);
  const trialEndsAt = new Date(Date.now() + 72 * 3600 * 1e3).toISOString();
  await designRepo.upsertPublish(planId, { slug: parsed.data.slug, status: "live", inGallery: parsed.data.inGallery, publishedRevision: project.revision, trialEndsAt });
  const site = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  return c.json({ publish: { canPublish: true, blockedReason: null, currentRevision: project.revision, rootDomain: `${cfg.publicBaseUrl}/published`, trialEndsAt, suggestedSlug: parsed.data.slug, canShareInGallery: true, galleryUrl: `${cfg.publicBaseUrl}/published`, site } });
});
planDesignRoutes.delete("/:id/design/publish", async (c) => {
  const planId = c.req.param("id");
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const existing = await designRepo.getPublish(planId, cfg.publicBaseUrl);
  if (!existing) return c.json({ error: "Situs belum dipublikasikan." }, 404);
  await designRepo.upsertPublish(planId, { slug: existing.slug, status: "offline", inGallery: false, publishedRevision: existing.publishedRevision, offlineReason: "Situs sedang diturunkan. Publikasikan lagi kapan saja." });
  return c.json({ publish: { canPublish: true, blockedReason: null, currentRevision: existing.publishedRevision, rootDomain: `${cfg.publicBaseUrl}/published`, site: await designRepo.getPublish(planId, cfg.publicBaseUrl) } });
});
planDesignRoutes.get("/:id/design/export", async (c) => {
  const planId = c.req.param("id");
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const plan = await planRepo.getPlan(planId);
  if (!plan) return c.json({ error: "Plan tidak ditemukan." }, 404);
  const pagesParam = c.req.query("pages");
  const filterIds = pagesParam ? new Set(pagesParam.split(",").map((s) => s.trim())) : null;
  const allPages = await designRepo.getPages(planId);
  const pages = filterIds ? allPages.filter((p) => filterIds.has(p.id)) : allPages;
  if (pages.length === 0) return c.json({ error: "Belum ada halaman untuk diekspor." }, 400);
  const system = await designRepo.getSystem(planId);
  const zipBytes = buildDesignZip({ plan, tokens: system?.tokens ?? DEFAULT_DESIGN_TOKENS, pages, modules: await designRepo.getModules(planId) });
  return new Response(zipBytes, {
    status: 200,
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${slugify(plan.title)}-desain.zip"` }
  });
});

// apps/api/src/routes/public.ts
import { Hono as Hono4 } from "hono";
var publicRoutes = new Hono4();
var PUBLISHED_SANDBOX_CSP = "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; img-src data: https:;";
publicRoutes.get("/api/public/share/:slug", async (c) => {
  const slug = c.req.param("slug");
  const planRepo = new PlanRepository();
  const designRepo = new DesignRepository();
  const cfg = getConfig();
  const isOwner = !cfg.appAccessKey || isRequestAuthorized(c.req.header("x-access-key"), c.req.header("cookie"), cfg.appAccessKey);
  const pub = await designRepo.getPublishedBySlug(slug);
  const planId = pub && pub.site.status === "live" ? pub.planId : isOwner ? slug : null;
  if (!planId) {
    return c.json({ error: "Snapshot proyek tidak ditemukan atau belum dipublikasikan." }, 404);
  }
  const real = await planRepo.getPlan(planId);
  if (!real) {
    return c.json({ error: "Snapshot proyek tidak ditemukan." }, 404);
  }
  return c.json({
    snapshot: {
      version: 1,
      plan: real,
      chat: await planRepo.getMessages(real.id),
      documents: await planRepo.getDocuments(real.id),
      features: await planRepo.getFeatures(real.id),
      tasks: await planRepo.getTasks(real.id),
      design: await designRepo.getPages(real.id)
    },
    updatedAt: real.updatedAt
  });
});
publicRoutes.get("/published/:slug", async (c) => {
  const slug = c.req.param("slug");
  const safeSlug = escapeHtml(slug);
  const designRepo = new DesignRepository();
  const found = await designRepo.getPublishedBySlug(slug);
  if (!found || found.site.status !== "live") {
    return c.html(
      `<!doctype html><html lang="id"><body style="font-family:Inter,system-ui;background:#FCFCFE;color:#0B1220;display:grid;place-items:center;min-height:100vh;margin:0"><div style="text-align:center"><h1>Situs Tidak Aktif</h1><p style="color:#5A6475">Halaman <code>${safeSlug}</code> sedang diturunkan atau tidak ditemukan.</p></div></body></html>`,
      404
    );
  }
  const pages = await designRepo.getPages(found.planId);
  const first = pages[0];
  if (!first) return c.text("No pages compiled yet.", 404);
  c.header("Content-Security-Policy", PUBLISHED_SANDBOX_CSP);
  c.header("X-Content-Type-Options", "nosniff");
  return c.html(first.html);
});

// apps/api/src/index.ts
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json",
  ".woff2": "font/woff2"
};
function createApp() {
  const cfg = getConfig();
  const app2 = new Hono5();
  app2.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return "";
        return cfg.allowedOrigins.includes(origin) ? origin : "";
      },
      credentials: true
    })
  );
  app2.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    if (c.req.path.startsWith("/api/")) {
      c.header("Cache-Control", "no-store");
    } else if (!c.req.path.startsWith("/published/")) {
      c.header("X-Frame-Options", "SAMEORIGIN");
    }
  });
  const requireAccess = async (c, next) => {
    const key = getConfig().appAccessKey;
    if (!key) return next();
    if (!isRequestAuthorized(c.req.header("x-access-key"), c.req.header("cookie"), key)) {
      return c.json({ error: "Kode akses diperlukan.", code: "ACCESS_KEY_REQUIRED" }, 401);
    }
    return next();
  };
  app2.get("/api/health", (c) => {
    const current = getConfig();
    return c.json({
      ok: true,
      database: Boolean(current.databaseUrl) ? "configured" : "missing",
      aiConfigured: Boolean(current.aiApiKey),
      aiModel: current.aiModel,
      aiDesignModel: current.aiDesignModel,
      accessGate: Boolean(current.appAccessKey)
    });
  });
  app2.use("/api/andal/*", requireAccess);
  app2.use("/api/plan/*", requireAccess);
  app2.use("/api/design/*", requireAccess);
  app2.route("/api", authRoutes);
  app2.route("/api/design", designCatalogRoutes);
  app2.route("/api/plan", planRoutes);
  app2.route("/api/plan", planDesignRoutes);
  app2.route("/", publicRoutes);
  app2.get("*", (c) => {
    if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/published/")) {
      return c.text("Not Found", 404);
    }
    const dist = resolve3(getConfig().webDistDir);
    if (!existsSync2(dist)) return c.text("DesainView API ready (web dist not built yet).", 200);
    const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
    const candidate = resolve3(join(dist, reqPath));
    const safeCandidate = candidate === dist || candidate.startsWith(dist + sep);
    if (safeCandidate && existsSync2(candidate) && extname(candidate)) {
      const mime = MIME_TYPES[extname(candidate)] ?? "application/octet-stream";
      return new Response(readFileSync3(candidate), { headers: { "content-type": mime } });
    }
    const indexHtml = join(dist, "index.html");
    if (existsSync2(indexHtml)) {
      return c.html(readFileSync3(indexHtml, "utf-8"));
    }
    return c.text("Not Found", 404);
  });
  return app2;
}
var isMain = !process.env.VERCEL && Boolean(process.argv[1] && process.argv[1].endsWith("index.ts"));
if (isMain) {
  (async () => {
    const cfg = getConfig();
    if (!cfg.databaseUrl) {
      console.error("FATAL: DATABASE_URL belum diisi di .env (Supabase URI atau Docker PostgreSQL).");
      process.exit(1);
    }
    await runMigrations(getDb());
    const app2 = createApp();
    serve({ fetch: app2.fetch, port: cfg.port }, (info) => {
      console.log(`DesainView running on http://localhost:${info.port} (AI configured=${Boolean(cfg.aiApiKey)}, model=${cfg.aiModel})`);
    });
  })().catch((err) => {
    console.error("Startup failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}

// apps/api/src/vercel.ts
var app = createApp();
var GET = handle(app);
var POST = handle(app);
var PUT = handle(app);
var PATCH = handle(app);
var DELETE = handle(app);
var OPTIONS = handle(app);
var vercel_default = handle(app);
export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT,
  vercel_default as default
};
