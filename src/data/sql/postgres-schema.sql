-- Career OS · PostgreSQL 16 schema（V1）
-- 与 SQLite 版保持同一套语义：workspace 仍以快照 + revision 为准，
-- 其它表是查询用的投影。执行时机：新库初始化、迁移前建表。

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id);

CREATE TABLE IF NOT EXISTS career_workspaces (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  snapshot_json jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspaces_updated ON career_workspaces (updated_at DESC);
-- 过渡期查询“谁在 executing”，后续拆表后可删。
CREATE INDEX IF NOT EXISTS idx_workspaces_roadmap_status
  ON career_workspaces ((snapshot_json #>> '{growthRoadmap,roadmapStatus}'));

CREATE TABLE IF NOT EXISTS career_profiles (
  id text NOT NULL,
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  target_role text NOT NULL,
  career_stage text NOT NULL,
  profile_summary text NOT NULL,
  strengths_json jsonb NOT NULL,
  weaknesses_json jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS resume_records (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_name text,
  file_key text,
  raw_text text NOT NULL,
  experience_facts_json jsonb NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_user ON resume_records (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS competency_assessments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  competency_name text NOT NULL,
  assessment_status text NOT NULL CHECK (assessment_status IN ('assessed','unknown','not_capable')),
  level text CHECK (level IS NULL OR level IN ('Lv0','Lv1','Lv2','Lv3','Lv4')),
  confidence numeric(4,3) NOT NULL,
  reasoning text NOT NULL,
  evidence_json jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (user_id, competency_name)
);

CREATE TABLE IF NOT EXISTS growth_records (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_type text NOT NULL,
  content_json jsonb NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_growth_records_user ON growth_records (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_memories (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  memory_type text NOT NULL,
  content_json jsonb NOT NULL,
  importance double precision NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_memories_user ON user_memories (user_id, importance DESC);

CREATE TABLE IF NOT EXISTS ai_usage_records (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  feature text NOT NULL,
  status text NOT NULL,
  input_tokens integer,
  output_tokens integer,
  total_tokens integer,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_feature_created
  ON ai_usage_records (user_id, feature, created_at DESC);

CREATE TABLE IF NOT EXISTS task_attachments (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_key text NOT NULL,
  extracted_text text NOT NULL DEFAULT '',
  parse_status text NOT NULL DEFAULT 'empty' CHECK (parse_status IN ('parsed','empty','failed')),
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_attachments_user ON task_attachments (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_provider_keys (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id text NOT NULL,
  encrypted_key text NOT NULL,
  key_last4 text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, provider_id)
);

CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider_id text NOT NULL,
  model text NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id text PRIMARY KEY,
  bucket text NOT NULL,
  subject text NOT NULL,
  outcome text NOT NULL,
  weight integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_lookup ON rate_limit_events (bucket, subject, created_at);

CREATE TABLE IF NOT EXISTS rate_limit_blocks (
  key text PRIMARY KEY,
  blocked_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL
);
