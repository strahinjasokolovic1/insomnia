-- Track failed PIN login attempts per table UUID for brute-force protection.
-- The table-login edge function checks this table before processing a login.
CREATE TABLE IF NOT EXISTS login_attempts (
  id          BIGSERIAL PRIMARY KEY,
  table_uuid  UUID        NOT NULL,
  succeeded   BOOLEAN     NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_lookup
  ON login_attempts (table_uuid, succeeded, attempted_at DESC);

-- Auto-clean attempts older than 1 hour to keep the table small.
-- Run this via a pg_cron job or Supabase scheduled function if needed.
-- For now, the edge function only looks back 5 minutes so old rows are harmless.

-- Restrict access: only the service role (used by edge functions) may write.
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;

-- No public access at all — all access goes through the admin client in edge functions.
CREATE POLICY "No public access" ON login_attempts
  AS RESTRICTIVE
  FOR ALL
  TO PUBLIC
  USING (FALSE);
