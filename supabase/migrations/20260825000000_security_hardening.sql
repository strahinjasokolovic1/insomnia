-- Security hardening for guest sessions, atomic rate limits, and dashboard staff.

CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS public.club_sessions (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  session_version bigint NOT NULL DEFAULT 1 CHECK (session_version > 0),
  is_active boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.club_sessions (id, session_version, is_active)
VALUES (true, 1, false)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.club_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_sessions FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS private.dashboard_staff_allowlist (
  email text PRIMARY KEY CHECK (email = lower(email))
);

INSERT INTO private.dashboard_staff_allowlist (email)
VALUES
  ('antijevicstefanit@gmail.com'),
  ('insomnia.services.dev@gmail.com')
ON CONFLICT (email) DO NOTHING;

CREATE OR REPLACE FUNCTION private.is_dashboard_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.dashboard_staff_allowlist
    WHERE email = lower(coalesce((SELECT auth.jwt() ->> 'email'), ''))
  )
  AND coalesce((SELECT auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

REVOKE ALL ON FUNCTION private.is_dashboard_staff() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_dashboard_staff() TO authenticated;

CREATE OR REPLACE FUNCTION private.on_email_identity_make_staff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF new.provider = 'email'
     AND EXISTS (
       SELECT 1
       FROM private.dashboard_staff_allowlist
       WHERE email = lower(coalesce((SELECT email FROM auth.users WHERE id = new.user_id), ''))
     ) THEN
    UPDATE auth.users
    SET raw_app_meta_data =
      coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'dashboard_staff')
    WHERE id = new.user_id
      AND coalesce(is_anonymous, false) = false;
  END IF;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_email_identity_make_staff ON auth.identities;
CREATE TRIGGER on_email_identity_make_staff
AFTER INSERT OR UPDATE OF provider ON auth.identities
FOR EACH ROW
EXECUTE FUNCTION private.on_email_identity_make_staff();

CREATE OR REPLACE FUNCTION private.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claims jsonb := event->'claims';
  email_allowed boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM private.dashboard_staff_allowlist
    WHERE email = lower(coalesce((SELECT email FROM auth.users WHERE id = (event->>'user_id')::uuid), ''))
  ) INTO email_allowed;

  IF email_allowed
     AND coalesce((claims->>'is_anonymous')::boolean, false) IS NOT TRUE THEN
    claims := jsonb_set(
      claims,
      '{app_metadata}',
      coalesce(claims->'app_metadata', '{}'::jsonb) || jsonb_build_object('role', 'dashboard_staff'),
      true
    );
  ELSE
    claims := jsonb_set(
      claims,
      '{app_metadata}',
      coalesce(claims->'app_metadata', '{}'::jsonb) - 'role',
      true
    );
  END IF;

  RETURN jsonb_set(event, '{claims}', claims);
END;
$$;

GRANT USAGE ON SCHEMA private TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION private.custom_access_token_hook(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION private.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;

UPDATE auth.users
SET raw_app_meta_data =
  CASE
    WHEN EXISTS (
      SELECT 1
      FROM private.dashboard_staff_allowlist
      WHERE email = lower(coalesce(auth.users.email, ''))
    )
    THEN coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'dashboard_staff')
    ELSE coalesce(raw_app_meta_data, '{}'::jsonb) - 'role'
  END
WHERE coalesce(is_anonymous, false) = false;

CREATE OR REPLACE FUNCTION public.consume_table_rate_limit(
  p_table_uuid uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_table_uuid::text || ':' || p_action, 0)
  );

  SELECT count(*) INTO current_count
  FROM public.table_action_attempts
  WHERE table_uuid = p_table_uuid
    AND action = p_action
    AND attempted_at >= now() - make_interval(secs => p_window_seconds);

  IF current_count >= p_limit THEN
    RETURN false;
  END IF;

  INSERT INTO public.table_action_attempts (table_uuid, action)
  VALUES (p_table_uuid, p_action);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_source_rate_limit(
  p_source_key text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_source_key || ':' || p_action, 0)
  );

  SELECT count(*) INTO current_count
  FROM public.request_action_attempts
  WHERE source_key = p_source_key
    AND action = p_action
    AND attempted_at >= now() - make_interval(secs => p_window_seconds);

  IF current_count >= p_limit THEN
    RETURN false;
  END IF;

  INSERT INTO public.request_action_attempts (source_key, action)
  VALUES (p_source_key, p_action);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_table_rate_limit(uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_source_rate_limit(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_table_rate_limit(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_source_rate_limit(text, text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.start_club_session()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  next_version bigint;
BEGIN
  IF NOT private.is_dashboard_staff() THEN
    RAISE EXCEPTION 'Dashboard staff access required';
  END IF;

  UPDATE public.club_sessions
  SET session_version = session_version + 1,
      is_active = true,
      updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;
  RETURN next_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_club_session()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  next_version bigint;
BEGIN
  IF NOT private.is_dashboard_staff() THEN
    RAISE EXCEPTION 'Dashboard staff access required';
  END IF;

  UPDATE public.club_sessions
  SET session_version = session_version + 1,
      is_active = false,
      updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;
  RETURN next_version;
END;
$$;

REVOKE ALL ON FUNCTION public.start_club_session() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.end_club_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_club_session(), public.end_club_session() TO authenticated;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public."Table",
  public."Orders",
  public."Item",
  public."Product",
  public."ProductCategory",
  public."ProductHistory"
TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['Table', 'Orders', 'Item', 'Product', 'ProductCategory', 'ProductHistory']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS dashboard_staff_all ON public.%I', table_name);
    EXECUTE format(
      'CREATE POLICY dashboard_staff_all ON public.%I FOR ALL TO authenticated USING ((select private.is_dashboard_staff())) WITH CHECK ((select private.is_dashboard_staff()))',
      table_name
    );
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
  END LOOP;
END
$$;

REVOKE EXECUTE ON FUNCTION public.broadcast_catalog_refresh() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.broadcast_table_status() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_anonymous_users() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.delete_anonymous_users() SET search_path = public;

DROP POLICY IF EXISTS deny_club_sessions_access ON public.club_sessions;
CREATE POLICY deny_club_sessions_access ON public.club_sessions
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_user_access ON public."User";
CREATE POLICY deny_user_access ON public."User"
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

ALTER TABLE public."Orders"
  ADD COLUMN IF NOT EXISTS client_request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS orders_table_client_request_id_idx
  ON public."Orders" ("idTable", client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_guest_order(
  p_table_uuid uuid,
  p_items jsonb,
  p_special_requests text DEFAULT '',
  p_gifting_to bigint DEFAULT NULL,
  p_client_request_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table_id bigint;
  v_order public."Orders"%ROWTYPE;
  v_product_id bigint;
  v_quantity integer;
  v_seen_ids bigint[] := '{}';
  v_item jsonb;
BEGIN
  SELECT "idTable" INTO v_table_id
  FROM public."Table"
  WHERE uuid = p_table_uuid
  FOR SHARE;

  IF v_table_id IS NULL THEN
    RAISE EXCEPTION 'Table not found';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1
     OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Invalid order items';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_order
    FROM public."Orders"
    WHERE "idTable" = v_table_id
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      RETURN to_jsonb(v_order);
    END IF;
  END IF;

  IF p_special_requests IS NULL OR length(p_special_requests) > 500 THEN
    RAISE EXCEPTION 'Invalid special request';
  END IF;

  IF p_gifting_to IS NOT NULL THEN
    IF p_gifting_to = v_table_id
       OR NOT EXISTS (SELECT 1 FROM public."Table" WHERE "idTable" = p_gifting_to) THEN
      RAISE EXCEPTION 'Invalid gifting target';
    END IF;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'idProduct')::bigint;
    v_quantity := (v_item->>'quantity')::integer;

    IF v_product_id <= 0 OR v_quantity < 1 OR v_quantity > 20
       OR v_product_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Invalid order item';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public."Product"
      WHERE "idProduct" = v_product_id AND available = true
    ) THEN
      RAISE EXCEPTION 'Product unavailable';
    END IF;

    v_seen_ids := array_append(v_seen_ids, v_product_id);
  END LOOP;

  INSERT INTO public."Orders" (
    "idTable", "orderKind", "recipientTableId", "specialRequests",
    status, client_request_id
  )
  VALUES (
    v_table_id,
    CASE WHEN p_gifting_to IS NULL THEN 'standard' ELSE 'gift' END,
    p_gifting_to::integer,
    left(trim(p_special_requests), 500),
    0,
    p_client_request_id
  )
  RETURNING * INTO v_order;

  INSERT INTO public."Item" ("idOrder", "idProduct", quantity)
  SELECT v_order."idOrder",
         (value->>'idProduct')::bigint,
         (value->>'quantity')::smallint
  FROM jsonb_array_elements(p_items);

  RETURN to_jsonb(v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid)
  TO service_role;

CREATE INDEX IF NOT EXISTS item_order_lookup_idx ON public."Item" ("idOrder");
CREATE INDEX IF NOT EXISTS item_product_lookup_idx ON public."Item" ("idProduct");
CREATE INDEX IF NOT EXISTS product_category_lookup_idx ON public."Product" ("idProductCategoryFK");
CREATE INDEX IF NOT EXISTS product_history_product_lookup_idx ON public."ProductHistory" ("idProduct");
