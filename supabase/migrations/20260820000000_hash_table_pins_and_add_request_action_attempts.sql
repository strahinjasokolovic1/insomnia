CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE "Table"
  ADD COLUMN IF NOT EXISTS pin_hash TEXT;

UPDATE "Table"
SET pin_hash = encode(extensions.digest(trim(pin::text), 'sha256'), 'hex')
WHERE pin IS NOT NULL
  AND (pin_hash IS NULL OR pin_hash = '');

CREATE TABLE IF NOT EXISTS request_action_attempts (
  id           BIGSERIAL PRIMARY KEY,
  source_key   TEXT        NOT NULL,
  action       TEXT        NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_request_action_attempts_lookup
  ON request_action_attempts (source_key, action, attempted_at DESC);

ALTER TABLE request_action_attempts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'request_action_attempts'
      AND policyname = 'No public access'
  ) THEN
    CREATE POLICY "No public access" ON request_action_attempts
      AS RESTRICTIVE
      FOR ALL
      TO PUBLIC
      USING (FALSE);
  END IF;
END $$;
