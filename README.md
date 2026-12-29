# DesainView — Production Ready (Supabase / PostgreSQL + Docker + Live AI + Clearday UI)

Platform AI untuk mengubah ide aplikasi menjadi **PRD 7 bagian**, **Roadmap**, **Task siap-paste**, dan **Prototipe interaktif `react-jsx@1`** dengan sistem desain **Clearday** (`DESIGN.md`).

> **Catatan:** Mode simulasi (`mock`) telah **dihapus total**. Aplikasi ini berjalan 100% menggunakan **PostgreSQL (Supabase atau Docker)** dan **API Key OpenAI-compatible live**.

---

## 1. Persiapan Environment (`.env`)

```bash
cd /home/rapit/desainview/app
cp .env.example .env
```

Isi variabel berikut di `.env`:

```env
# Pilih salah satu: Supabase Transaction Pooler atau Docker PostgreSQL
DATABASE_URL=postgresql://postgres.<ref>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres

# API Key OpenAI-compatible kamu (OpenRouter, OpenAI, DeepSeek, Groq, Ollama, dll.)
AI_BASE_URL=https://openrouter.ai/api/v1
AI_API_KEY=sk-isi-api-key-kamu
AI_MODEL=deepseek/deepseek-chat
AI_DESIGN_MODEL=

# Opsional: kunci akses sederhana (password gate) untuk deploy pribadi
APP_ACCESS_KEY=

PORT=3001
PUBLIC_BASE_URL=http://localhost:3001
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001
```

---

## 2. Opsi Deploy A — Pakai Supabase (Gratis, Tanpa Docker)

1. Buat project baru di [supabase.com](https://supabase.com) (region Singapore disarankan).
2. Buka **SQL Editor** → paste & jalankan isi file [supabase/migrations/0001_init.sql](./supabase/migrations/0001_init.sql) *(atau jalankan `npm run db:migrate` setelah mengisi `DATABASE_URL`)*.
3. Install & jalankan lokal:
   ```bash
   npm install
   npm run db:migrate
   npm run dev
   ```
   Buka **`http://localhost:5173`**.

---

## 3. Opsi Deploy B — Pakai Docker Compose (PostgreSQL 16 + Single Container)

```bash
cp .env.example .env
# Isi AI_BASE_URL, AI_API_KEY, AI_MODEL, dan POSTGRES_PASSWORD
docker compose up -d --build
```
Aplikasi otomatis aktif di **`http://localhost:3001`** (API + Frontend Clearday + `/published/:slug` dalam 1 container!).

---

## 4. Verifikasi & Test

- `npm run typecheck` — cek TypeScript di `shared`, `api`, dan `web`
- `npm run build` — build production seluruh workspace
- `npm test` — integration test otomatis memakai **test-only harness** (`pg-mem` + local OpenAI-compatible test server; nol kode mock di aplikasi produksi)
