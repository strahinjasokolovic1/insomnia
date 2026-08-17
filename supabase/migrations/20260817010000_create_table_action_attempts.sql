CREATE TABLE IF NOT EXISTS table_action_attempts (
  id           BIGSERIAL PRIMARY KEY,
  table_uuid   UUID        NOT NULL,
  action       TEXT        NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_table_action_attempts_lookup
  ON table_action_attempts (table_uuid, action, attempted_at DESC);

ALTER TABLE table_action_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "No public access" ON table_action_attempts
  AS RESTRICTIVE
  FOR ALL
  TO PUBLIC
  USING (FALSE);
