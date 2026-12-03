-- Night-scoped guest data, server-side sales statistics and hardening.
--
-- * Orders remember the club session (night) they were placed in, so the
--   leaderboard, gift messages and order history can be limited to one night.
-- * Items keep the unit price at the time of ordering, so price changes do
--   not rewrite past revenue.
-- * Deleting a table keeps its finished orders (sales history).
-- * Finished orders update ProductHistory and Product.numOfOrders in the
--   database (one transaction, no double counting, Belgrade month).
-- * Ending a night also resets waiter calls and table profiles.
-- * Rate-limit tables are pruned, anon table grants and duplicate unique
--   constraints are removed, User leaves the realtime publication.

-- ---------------------------------------------------------------------------
-- 1. Night scope on orders + price snapshot on items
-- ---------------------------------------------------------------------------
ALTER TABLE public."Orders" ADD COLUMN IF NOT EXISTS session_version bigint;
ALTER TABLE public."Item" ADD COLUMN IF NOT EXISTS unit_price integer;

-- Orders placed since the currently active night started belong to it.
UPDATE public."Orders" o
SET session_version = cs.session_version
FROM public.club_sessions cs
WHERE cs.id = true
  AND cs.is_active
  AND o.session_version IS NULL
  AND o."orderTime" >= cs.updated_at;

UPDATE public."Item" i
SET unit_price = p.price
FROM public."Product" p
WHERE p."idProduct" = i."idProduct"
  AND i.unit_price IS NULL;

CREATE INDEX IF NOT EXISTS orders_session_table_idx
  ON public."Orders" (session_version, "idTable");
CREATE INDEX IF NOT EXISTS orders_table_time_idx
  ON public."Orders" ("idTable", "orderTime" DESC);

-- ---------------------------------------------------------------------------
-- 2. Deleting a table keeps its orders
-- ---------------------------------------------------------------------------
ALTER TABLE public."Orders" ALTER COLUMN "idTable" DROP NOT NULL;
ALTER TABLE public."Orders" DROP CONSTRAINT IF EXISTS "Orders_idTable_fkey";
ALTER TABLE public."Orders"
  ADD CONSTRAINT "Orders_idTable_fkey" FOREIGN KEY ("idTable")
  REFERENCES public."Table" ("idTable") ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 3. Usernames: unique regardless of case and surrounding spaces
-- ---------------------------------------------------------------------------
UPDATE public."Table" SET username = NULL WHERE username IS NOT NULL AND btrim(username) = '';
UPDATE public."Table" SET description = NULL WHERE description IS NOT NULL AND btrim(description) = '';
ALTER TABLE public."Table" DROP CONSTRAINT IF EXISTS "Table_username_key";
CREATE UNIQUE INDEX IF NOT EXISTS table_username_ci_key
  ON public."Table" (lower(btrim(username)))
  WHERE username IS NOT NULL AND btrim(username) <> '';

-- ---------------------------------------------------------------------------
-- 4. ProductHistory maintained by the database
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS product_history_product_month_key
  ON public."ProductHistory" ("idProduct", year, month);
DROP INDEX IF EXISTS public.product_history_product_lookup_idx;

CREATE OR REPLACE FUNCTION private.record_finished_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_local timestamp := now() AT TIME ZONE 'Europe/Belgrade';
  v_month smallint := extract(month FROM v_local)::smallint;
  v_year smallint := extract(year FROM v_local)::smallint;
BEGIN
  INSERT INTO public."ProductHistory" ("idProduct", month, year, "numOfOrders")
  SELECT i."idProduct", v_month, v_year, sum(i.quantity)::integer
  FROM public."Item" i
  WHERE i."idOrder" = NEW."idOrder"
  GROUP BY i."idProduct"
  ON CONFLICT ("idProduct", year, month)
  DO UPDATE SET "numOfOrders" = public."ProductHistory"."numOfOrders" + EXCLUDED."numOfOrders";

  UPDATE public."Product" p
  SET "numOfOrders" = p."numOfOrders" + s.qty
  FROM (
    SELECT i."idProduct", sum(i.quantity)::bigint AS qty
    FROM public."Item" i
    WHERE i."idOrder" = NEW."idOrder"
    GROUP BY i."idProduct"
  ) s
  WHERE p."idProduct" = s."idProduct";

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.record_finished_order() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_record_finished ON public."Orders";
CREATE TRIGGER orders_record_finished
  AFTER UPDATE OF status ON public."Orders"
  FOR EACH ROW
  WHEN (NEW.status = 10 AND OLD.status IS DISTINCT FROM 10)
  EXECUTE FUNCTION private.record_finished_order();

-- Product.numOfOrders was never maintained; rebuild it from the history.
UPDATE public."Product" p
SET "numOfOrders" = coalesce((
  SELECT sum(h."numOfOrders")
  FROM public."ProductHistory" h
  WHERE h."idProduct" = p."idProduct"
), 0);

-- The dashboard no longer writes ProductHistory itself. Revoking the write
-- grants makes older dashboard builds fail those writes instead of counting
-- every finished order twice.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public."ProductHistory" FROM authenticated;

-- ---------------------------------------------------------------------------
-- 5. Guest checkout stores the night and the unit price
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_guest_order(
  p_table_uuid uuid,
  p_items jsonb,
  p_special_requests text DEFAULT '',
  p_gifting_to bigint DEFAULT NULL,
  p_client_request_id uuid DEFAULT NULL,
  p_gift_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_table_id bigint;
  v_order public."Orders"%ROWTYPE;
  v_product_id bigint;
  v_quantity integer;
  v_seen_ids bigint[] := '{}';
  v_item jsonb;
  v_session_active boolean;
  v_session_version bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('club-session-lifecycle', 0));
  SELECT is_active, session_version INTO v_session_active, v_session_version
  FROM public.club_sessions WHERE id = true FOR UPDATE;
  IF v_session_active IS DISTINCT FROM true THEN RAISE EXCEPTION 'Club session is not active'; END IF;

  SELECT "idTable" INTO v_table_id FROM public."Table" WHERE uuid = p_table_uuid FOR SHARE;
  IF v_table_id IS NULL THEN RAISE EXCEPTION 'Table not found'; END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Invalid order items';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public."Orders"
    WHERE "idTable" = v_table_id AND client_request_id = p_client_request_id;
    IF FOUND THEN RETURN to_jsonb(v_order); END IF;
  END IF;

  IF p_special_requests IS NULL OR length(p_special_requests) > 500 THEN
    RAISE EXCEPTION 'Invalid special request';
  END IF;
  IF p_gifting_to IS NULL AND nullif(trim(coalesce(p_gift_message, '')), '') IS NOT NULL THEN
    RAISE EXCEPTION 'Gift message requires a gifting target';
  END IF;
  IF p_gifting_to IS NOT NULL THEN
    IF p_gifting_to = v_table_id OR NOT EXISTS (SELECT 1 FROM public."Table" WHERE "idTable" = p_gifting_to) THEN
      RAISE EXCEPTION 'Invalid gifting target';
    END IF;
    IF nullif(trim(coalesce(p_gift_message, '')), '') IS NULL OR length(p_gift_message) > 500 THEN
      RAISE EXCEPTION 'Gift message is required';
    END IF;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'idProduct')::bigint;
    v_quantity := (v_item->>'quantity')::integer;
    IF v_product_id IS NULL OR v_quantity IS NULL OR v_product_id <= 0
       OR v_quantity < 1 OR v_quantity > 20 OR v_product_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Invalid order item';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public."Product" WHERE "idProduct" = v_product_id AND available = true) THEN
      RAISE EXCEPTION 'Product unavailable';
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_product_id);
  END LOOP;

  INSERT INTO public."Orders" (
    "idTable", "orderKind", "recipientTableId", "specialRequests", "giftMessage",
    status, client_request_id, session_version
  )
  VALUES (
    v_table_id,
    CASE WHEN p_gifting_to IS NULL THEN 'standard' ELSE 'gift' END,
    p_gifting_to::integer,
    left(trim(p_special_requests), 500),
    CASE WHEN p_gifting_to IS NULL THEN NULL ELSE left(trim(p_gift_message), 500) END,
    0,
    p_client_request_id,
    v_session_version
  )
  RETURNING * INTO v_order;

  INSERT INTO public."Item" ("idOrder", "idProduct", quantity, unit_price)
  SELECT v_order."idOrder", p."idProduct", (e.value->>'quantity')::smallint, p.price
  FROM jsonb_array_elements(p_items) e
  JOIN public."Product" p ON p."idProduct" = (e.value->>'idProduct')::bigint;

  RETURN to_jsonb(v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid, text) TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Ending a night resets waiter calls and table profiles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.end_club_session()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private'
AS $$
DECLARE next_version bigint;
BEGIN
  IF NOT private.is_dashboard_staff() THEN RAISE EXCEPTION 'Dashboard staff access required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('club-session-lifecycle', 0));

  DELETE FROM public."Item" WHERE "idOrder" IN (SELECT "idOrder" FROM public."Orders" WHERE status <> 10);
  DELETE FROM public."Orders" WHERE status <> 10;

  UPDATE public."Table"
  SET "waiterCall" = false, username = NULL, description = NULL, party_photo = NULL
  WHERE "waiterCall" IS TRUE OR username IS NOT NULL OR description IS NOT NULL OR party_photo IS NOT NULL;

  UPDATE public.club_sessions
  SET session_version = session_version + 1, is_active = false, updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;

  RETURN next_version;
END;
$$;

REVOKE ALL ON FUNCTION public.end_club_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_club_session() TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Leaderboard totals for one night (edge functions only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_leaderboard_totals(p_session_version bigint)
RETURNS TABLE ("idTable" bigint, total bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT o."idTable", sum(i.quantity * coalesce(i.unit_price, p.price, 0))::bigint
  FROM public."Orders" o
  JOIN public."Item" i ON i."idOrder" = o."idOrder"
  LEFT JOIN public."Product" p ON p."idProduct" = i."idProduct"
  WHERE o.session_version = p_session_version
    AND o."idTable" IS NOT NULL
  GROUP BY o."idTable";
$$;

REVOKE ALL ON FUNCTION public.guest_leaderboard_totals(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_leaderboard_totals(bigint) TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Sales statistics for the admin page (no 1000-row cap, Belgrade hours)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_sales_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_night bigint;
  v_result jsonb;
BEGIN
  IF NOT private.is_dashboard_staff() THEN RAISE EXCEPTION 'Dashboard staff access required'; END IF;

  SELECT max(session_version) INTO v_night FROM public."Orders" WHERE status = 10;

  WITH finished AS (
    SELECT
      o."idOrder",
      o.session_version,
      extract(hour FROM o."orderTime" AT TIME ZONE 'Europe/Belgrade')::int AS hour,
      coalesce(sum(i.quantity * coalesce(i.unit_price, p.price, 0)), 0)::bigint AS revenue
    FROM public."Orders" o
    LEFT JOIN public."Item" i ON i."idOrder" = o."idOrder"
    LEFT JOIN public."Product" p ON p."idProduct" = i."idProduct"
    WHERE o.status = 10
    GROUP BY o."idOrder"
  ),
  hours AS (SELECT generate_series(0, 23) AS hour)
  SELECT jsonb_build_object(
    'totalRevenue', coalesce((SELECT sum(revenue) FROM finished), 0),
    'orderCount', (SELECT count(*) FROM finished),
    'hours', (
      SELECT jsonb_agg(jsonb_build_object(
        'hour', h.hour,
        'count', (SELECT count(*) FROM finished f WHERE f.hour = h.hour),
        'revenue', coalesce((SELECT sum(revenue) FROM finished f WHERE f.hour = h.hour), 0)
      ) ORDER BY h.hour)
      FROM hours h
    ),
    'night', jsonb_build_object(
      'sessionVersion', v_night,
      'totalRevenue', coalesce((SELECT sum(revenue) FROM finished WHERE session_version = v_night), 0),
      'orderCount', (SELECT count(*) FROM finished WHERE session_version = v_night),
      'hours', (
        SELECT jsonb_agg(jsonb_build_object(
          'hour', h.hour,
          'count', (SELECT count(*) FROM finished f WHERE f.hour = h.hour AND f.session_version = v_night),
          'revenue', coalesce((SELECT sum(revenue) FROM finished f WHERE f.hour = h.hour AND f.session_version = v_night), 0)
        ) ORDER BY h.hour)
        FROM hours h
      )
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_sales_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_sales_stats() TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Rate-limit tables are pruned (no pg_cron on this project)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_table_rate_limit(
  p_table_uuid uuid, p_action text, p_limit integer, p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE current_count integer;
BEGIN
  IF random() < 0.02 THEN
    DELETE FROM public.table_action_attempts WHERE attempted_at < now() - interval '1 day';
    DELETE FROM public.login_attempts WHERE attempted_at < now() - interval '1 day';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_table_uuid::text || ':' || p_action, 0));
  SELECT count(*) INTO current_count FROM public.table_action_attempts
  WHERE table_uuid = p_table_uuid AND action = p_action
    AND attempted_at >= now() - make_interval(secs => p_window_seconds);
  IF current_count >= p_limit THEN RETURN false; END IF;
  INSERT INTO public.table_action_attempts (table_uuid, action) VALUES (p_table_uuid, p_action);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_source_rate_limit(
  p_source_key text, p_action text, p_limit integer, p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE current_count integer;
BEGIN
  IF random() < 0.02 THEN
    DELETE FROM public.request_action_attempts WHERE attempted_at < now() - interval '1 day';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_source_key || ':' || p_action, 0));
  SELECT count(*) INTO current_count FROM public.request_action_attempts
  WHERE source_key = p_source_key AND action = p_action
    AND attempted_at >= now() - make_interval(secs => p_window_seconds);
  IF current_count >= p_limit THEN RETURN false; END IF;
  INSERT INTO public.request_action_attempts (source_key, action) VALUES (p_source_key, p_action);
  RETURN true;
END;
$$;

DELETE FROM public.table_action_attempts WHERE attempted_at < now() - interval '1 day';
DELETE FROM public.request_action_attempts WHERE attempted_at < now() - interval '1 day';
DELETE FROM public.login_attempts WHERE attempted_at < now() - interval '1 day';

-- ---------------------------------------------------------------------------
-- 10. Hardening
-- ---------------------------------------------------------------------------
-- Guests only talk to edge functions; anon needs no table access at all.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

-- Staff accounts must never be streamed over realtime.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'User'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public."User";
  END IF;
END $$;

-- Unique constraints that duplicate the primary keys. Foreign keys bound to
-- them are recreated first so they bind to the primary keys instead.
ALTER TABLE public."Item" DROP CONSTRAINT IF EXISTS "Item_idOrder_fkey";
ALTER TABLE public."Product" DROP CONSTRAINT IF EXISTS "Product_idProductCategoryFK_fkey";
ALTER TABLE public."Orders" DROP CONSTRAINT IF EXISTS "Order_idOrder_key";
ALTER TABLE public."ProductCategory" DROP CONSTRAINT IF EXISTS "ProductCategory_idProductCategory_key";
ALTER TABLE public."Item" DROP CONSTRAINT IF EXISTS "Item_idItem_key";
ALTER TABLE public."User" DROP CONSTRAINT IF EXISTS "User_idUser_key";

ALTER TABLE public."Item"
  ADD CONSTRAINT "Item_idOrder_fkey" FOREIGN KEY ("idOrder")
  REFERENCES public."Orders" ("idOrder") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."Product"
  ADD CONSTRAINT "Product_idProductCategoryFK_fkey" FOREIGN KEY ("idProductCategoryFK")
  REFERENCES public."ProductCategory" ("idProductCategory") ON UPDATE CASCADE;
