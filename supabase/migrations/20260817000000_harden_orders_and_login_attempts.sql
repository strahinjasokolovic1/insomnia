ALTER TABLE "Orders"
  ADD COLUMN IF NOT EXISTS "orderKind" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS "recipientTableId" INTEGER NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_orderkind_check'
  ) THEN
    ALTER TABLE "Orders"
      ADD CONSTRAINT orders_orderkind_check
      CHECK ("orderKind" IN ('standard', 'gift'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_recipient_table_fk'
  ) THEN
    ALTER TABLE "Orders"
      ADD CONSTRAINT orders_recipient_table_fk
      FOREIGN KEY ("recipientTableId") REFERENCES "Table" ("idTable")
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_recipient_lookup
  ON "Orders" ("recipientTableId", "orderTime" DESC);

UPDATE "Orders"
SET
  "orderKind" = 'gift',
  "recipientTableId" = ("status" % 1000)
WHERE
  "status" > 1000
  AND "recipientTableId" IS NULL;

ALTER TABLE login_attempts
  ADD COLUMN IF NOT EXISTS source_key TEXT NOT NULL DEFAULT 'unknown';

CREATE INDEX IF NOT EXISTS idx_login_attempts_source_lookup
  ON login_attempts (table_uuid, source_key, succeeded, attempted_at DESC);
