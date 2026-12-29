-- DesainView PostgreSQL / Supabase Migration (0001_init.sql)
-- Mengikuti Supabase Postgres Best Practices:
-- TIMESTAMPTZ, JSONB, BOOLEAN, NUMERIC(10,2), BIGSERIAL cursor, FK indexes, idempotency_key UNIQUE, dan RLS enabled.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  onboarding_completed BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL,
  workspace_name TEXT NOT NULL,
  title TEXT NOT NULL,
  idea TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'id',
  tech_stack_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  extras_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  question_answers_json JSONB NOT NULL DEFAULT '{"questions":[],"answers":{}}'::jsonb,
  chat_summary TEXT,
  chat_summary_up_to_position INTEGER NOT NULL DEFAULT 0,
  prd_summary TEXT,
  prd_summary_version INTEGER,
  sync_state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  step INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  cycle INTEGER NOT NULL DEFAULT 1,
  design_first BOOLEAN NOT NULL DEFAULT false,
  agent_context_mode TEXT NOT NULL DEFAULT 'mirage',
  prompt_copied BOOLEAN NOT NULL DEFAULT false,
  starter_template_json JSONB,
  has_desain_project BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plan_chat_messages (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  role TEXT NOT NULL,
  parts_json JSONB NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(plan_id, position)
);

CREATE TABLE IF NOT EXISTS plan_documents (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'prd',
  version INTEGER NOT NULL,
  content_md TEXT NOT NULL,
  summary TEXT,
  created_by TEXT NOT NULL DEFAULT 'agent',
  change_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(plan_id, doc_type, version)
);

CREATE TABLE IF NOT EXISTS features (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES features(id) ON DELETE CASCADE,
  icon TEXT NOT NULL DEFAULT 'layers',
  name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  spec TEXT NOT NULL DEFAULT '',
  phase INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'ai',
  status TEXT NOT NULL DEFAULT 'todo',
  is_draft BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'medium'
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  feature_id TEXT REFERENCES features(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  layer TEXT NOT NULL DEFAULT 'frontend',
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'todo',
  pasted BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0,
  log_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS design_projects (
  plan_id TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  revision TEXT NOT NULL,
  runtime TEXT NOT NULL DEFAULT 'react-jsx@1',
  preset_id TEXT,
  template_id TEXT,
  viewport TEXT NOT NULL DEFAULT 'desktop',
  proposal_json JSONB,
  remembered_decisions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_systems (
  plan_id TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  revision TEXT NOT NULL,
  preset_id TEXT,
  tokens_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_pages (
  id TEXT NOT NULL,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  route TEXT NOT NULL,
  viewport_width INTEGER NOT NULL DEFAULT 1440,
  viewport_height INTEGER NOT NULL DEFAULT 960,
  layout_key TEXT,
  source_jsx TEXT NOT NULL,
  css_text TEXT NOT NULL DEFAULT '',
  html_srcdoc TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (plan_id, id)
);

CREATE TABLE IF NOT EXISTS design_modules (
  id TEXT NOT NULL,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'layout',
  source_jsx TEXT NOT NULL,
  css_text TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (plan_id, id)
);

CREATE TABLE IF NOT EXISTS design_runs (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  pages_json JSONB NOT NULL,
  activity_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  reply TEXT,
  closing_json JSONB,
  error TEXT,
  reserved_credits NUMERIC(10,2) NOT NULL DEFAULT 0,
  spent_credits NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS design_chat_items (
  item_key TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  after_pos INTEGER NOT NULL DEFAULT 1,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_events (
  id BIGSERIAL PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS published_sites (
  plan_id TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  offline_reason TEXT,
  in_gallery BOOLEAN NOT NULL DEFAULT false,
  published_revision TEXT NOT NULL,
  trial_ends_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public_shares (
  slug TEXT PRIMARY KEY,
  plan_id TEXT REFERENCES plans(id) ON DELETE SET NULL,
  snapshot_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast FK lookups, sorting, and SSE cursor replay
CREATE INDEX IF NOT EXISTS idx_plans_user_updated ON plans(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_plan_chat_plan_pos ON plan_chat_messages(plan_id, position);
CREATE INDEX IF NOT EXISTS idx_plan_docs_plan_ver ON plan_documents(plan_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_features_plan_phase ON features(plan_id, phase, position);
CREATE INDEX IF NOT EXISTS idx_tasks_plan_feature ON tasks(plan_id, feature_id, position);
CREATE INDEX IF NOT EXISTS idx_design_events_plan_id ON design_events(plan_id, id);
CREATE INDEX IF NOT EXISTS idx_design_runs_plan_created ON design_runs(plan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_user ON credit_ledger(user_id);

-- Security: enable RLS on every table so Supabase PostgREST anon key cannot read/write directly
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE features ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_systems ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_chat_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE published_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_shares ENABLE ROW LEVEL SECURITY;
