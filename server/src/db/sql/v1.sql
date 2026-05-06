-- web-agent v1.sql — single-transaction migration
-- Source-of-truth: SCHEMA.md §1.2 - §1.12 + §2.2
-- Applied as a single transaction by server/src/db/migrate.ts.
-- meta.schema_version is written by migrate.ts after this script succeeds.

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE profiles (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  runtime         TEXT NOT NULL CHECK (runtime IN ('claude','codex')),
  model           TEXT,
  permission_mode TEXT NOT NULL CHECK (permission_mode IN ('standard','yolo')) DEFAULT 'standard',
  config          TEXT NOT NULL,
  secrets         TEXT,
  is_active       INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE UNIQUE INDEX uq_profiles_active_per_runtime ON profiles (runtime) WHERE is_active = 1;
CREATE INDEX idx_profiles_runtime ON profiles (runtime);

CREATE TABLE auth_tokens (
  id            TEXT PRIMARY KEY,
  hash          TEXT NOT NULL,
  user_label    TEXT,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER,
  last_used_at  INTEGER,
  revoked_at    INTEGER
);
CREATE INDEX idx_auth_tokens_revoked ON auth_tokens (revoked_at);
CREATE INDEX idx_auth_tokens_expires ON auth_tokens (expires_at);

CREATE TABLE sessions (
  id                TEXT PRIMARY KEY,
  title             TEXT NOT NULL,
  runtime           TEXT NOT NULL CHECK (runtime IN ('claude','codex')),
  cwd               TEXT NOT NULL,
  profile_id        TEXT,
  model             TEXT,
  permission_mode   TEXT NOT NULL CHECK (permission_mode IN ('standard','yolo')) DEFAULT 'standard',
  resume_target     TEXT,
  status            TEXT NOT NULL CHECK (status IN ('idle','running','aborted','error','closed')) DEFAULT 'idle',
  last_seq          INTEGER NOT NULL DEFAULT 0,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  archived_at       INTEGER,
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE SET NULL
);
CREATE INDEX idx_sessions_runtime    ON sessions (runtime);
CREATE INDEX idx_sessions_status     ON sessions (status);
CREATE INDEX idx_sessions_updated_at ON sessions (updated_at DESC);
CREATE INDEX idx_sessions_archived   ON sessions (archived_at);

CREATE TABLE runs (
  id                TEXT PRIMARY KEY,
  session_id        TEXT NOT NULL,
  runtime           TEXT NOT NULL CHECK (runtime IN ('claude','codex')),
  permission_mode   TEXT NOT NULL CHECK (permission_mode IN ('standard','yolo')),
  cwd               TEXT NOT NULL,
  profile_snapshot  TEXT NOT NULL,
  argv              TEXT NOT NULL,
  env_keys          TEXT NOT NULL,
  pid               INTEGER,
  status            TEXT NOT NULL CHECK (status IN ('starting','running','completed','failed','aborted')) DEFAULT 'starting',
  exit_code         INTEGER,
  abort_reason      TEXT,
  started_at        INTEGER NOT NULL,
  ended_at          INTEGER,
  raw_dir           TEXT NOT NULL,
  home_dir          TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX idx_runs_session_id  ON runs (session_id, started_at DESC);
CREATE INDEX idx_runs_status      ON runs (status);
CREATE INDEX idx_runs_started_at  ON runs (started_at DESC);

CREATE TABLE events (
  session_id   TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  run_id       TEXT NOT NULL,
  type         TEXT NOT NULL,
  payload      TEXT NOT NULL,
  raw_ref      TEXT,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (session_id, seq),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (run_id)     REFERENCES runs(id)     ON DELETE CASCADE
);
CREATE INDEX idx_events_run_id     ON events (run_id, seq);
CREATE INDEX idx_events_type       ON events (session_id, type, seq);
CREATE INDEX idx_events_created_at ON events (created_at DESC);

CREATE TABLE attachments (
  id            TEXT PRIMARY KEY,
  session_id    TEXT,
  run_id        TEXT,
  user_label    TEXT NOT NULL,
  stored_name   TEXT NOT NULL,
  abs_path      TEXT NOT NULL,
  mime          TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  sha256        TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  consumed_at   INTEGER,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL,
  FOREIGN KEY (run_id)     REFERENCES runs(id)     ON DELETE SET NULL
);
CREATE INDEX idx_attachments_session_id ON attachments (session_id, created_at DESC);
CREATE INDEX idx_attachments_sha256     ON attachments (sha256);

CREATE TABLE interactions (
  id            TEXT PRIMARY KEY,
  run_id        TEXT NOT NULL,
  session_id    TEXT NOT NULL,
  kind          TEXT NOT NULL,
  prompt        TEXT NOT NULL,
  options       TEXT,
  status        TEXT NOT NULL CHECK (status IN ('pending','resolved','timeout','aborted')) DEFAULT 'pending',
  resolution    TEXT,
  resolver      TEXT,
  client_op_id  TEXT,
  created_at    INTEGER NOT NULL,
  resolved_at   INTEGER,
  FOREIGN KEY (run_id)     REFERENCES runs(id)     ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX idx_interactions_session ON interactions (session_id, status, created_at DESC);
CREATE INDEX idx_interactions_run     ON interactions (run_id, status);

CREATE TABLE mcp_servers (
  id           TEXT PRIMARY KEY,
  profile_id   TEXT,
  name         TEXT NOT NULL,
  transport    TEXT NOT NULL CHECK (transport IN ('stdio','sse','http')),
  config       TEXT NOT NULL,
  secrets      TEXT,
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  UNIQUE (profile_id, name),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
);
CREATE INDEX idx_mcp_servers_profile ON mcp_servers (profile_id, enabled);

CREATE TABLE skills (
  id           TEXT PRIMARY KEY,
  profile_id   TEXT,
  name         TEXT NOT NULL,
  description  TEXT,
  body         TEXT NOT NULL,
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  UNIQUE (profile_id, name),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
);
CREATE INDEX idx_skills_profile ON skills (profile_id, enabled);

CREATE TABLE idempotency_keys (
  client_op_id     TEXT PRIMARY KEY,
  scope            TEXT NOT NULL,
  request_hash     TEXT NOT NULL,
  response_status  TEXT NOT NULL CHECK (response_status IN ('ok','error')),
  response_pointer TEXT,
  created_at       INTEGER NOT NULL,
  expires_at       INTEGER NOT NULL
);
CREATE INDEX idx_idempotency_expires ON idempotency_keys (expires_at);
CREATE INDEX idx_idempotency_scope   ON idempotency_keys (scope, created_at DESC);

INSERT OR IGNORE INTO profiles (id, name, runtime, model, permission_mode, config, secrets, is_active, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000c1ad', 'claude-default', 'claude', NULL, 'standard', '{}', NULL, 0, CAST(strftime('%s','now') AS INTEGER)*1000, CAST(strftime('%s','now') AS INTEGER)*1000),
  ('00000000-0000-0000-0000-000000000c0d', 'codex-default',  'codex',  NULL, 'standard', '{}', NULL, 0, CAST(strftime('%s','now') AS INTEGER)*1000, CAST(strftime('%s','now') AS INTEGER)*1000);
