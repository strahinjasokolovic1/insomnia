-- Normalize gift messages and order lifecycle.

ALTER TABLE public."Orders"
  ADD COLUMN IF NOT EXISTS "giftMessage" text;

ALTER TABLE public."Orders"
  DROP CONSTRAINT IF EXISTS orders_gift_message_length_check;

ALTER TABLE public."Orders"
  ADD CONSTRAINT orders_gift_message_length_check
  CHECK ("giftMessage" IS NULL OR length("giftMessage") <= 500);

-- Legacy gift statuses encoded the recipient table as status - 1000.
-- Their lifecycle cannot be recovered, so preserve them as finalized gifts.
UPDATE public."Orders"
SET
  "orderKind" = 'gift',
  "recipientTableId" = ("status" % 1000),
  "status" = 10
WHERE "status" > 1000
  AND "recipientTableId" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public."Table"
    WHERE "pin_hash" IS NULL OR "pin_hash" = ''
  ) THEN
    RAISE EXCEPTION 'Cannot drop plaintext PINs while pin_hash is missing';
  END IF;
END
$$;

ALTER TABLE public."Table"
  DROP COLUMN IF EXISTS "pin";

-- Staff may read operational requests but never gift messages.
REVOKE SELECT ON TABLE public."Orders" FROM authenticated;
GRANT SELECT (
  "idOrder",
  "status",
  "idTable",
  "orderTime",
  "specialRequests",
  "orderKind",
  "recipientTableId",
  "client_request_id"
) ON TABLE public."Orders" TO authenticated;
REVOKE UPDATE ON TABLE public."Orders" FROM authenticated;
GRANT UPDATE ("status") ON TABLE public."Orders" TO authenticated;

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
SET search_path = public
AS $$
DECLARE
  v_table_id bigint;
  v_order public."Orders"%ROWTYPE;
  v_product_id bigint;
  v_quantity integer;
  v_seen_ids bigint[] := '{}';
  v_item jsonb;
  v_session_active boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('club-session-lifecycle', 0));

  SELECT is_active INTO v_session_active
  FROM public.club_sessions
  WHERE id = true
  FOR UPDATE;

  IF v_session_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Club session is not active';
  END IF;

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

  IF p_gifting_to IS NULL AND nullif(trim(coalesce(p_gift_message, '')), '') IS NOT NULL THEN
    RAISE EXCEPTION 'Gift message requires a gifting target';
  END IF;

  IF p_gifting_to IS NOT NULL THEN
    IF p_gifting_to = v_table_id
       OR NOT EXISTS (SELECT 1 FROM public."Table" WHERE "idTable" = p_gifting_to) THEN
      RAISE EXCEPTION 'Invalid gifting target';
    END IF;
    IF nullif(trim(coalesce(p_gift_message, '')), '') IS NULL
       OR length(p_gift_message) > 500 THEN
      RAISE EXCEPTION 'Gift message is required';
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
    "idTable",
    "orderKind",
    "recipientTableId",
    "specialRequests",
    "giftMessage",
    status,
    client_request_id
  )
  VALUES (
    v_table_id,
    CASE WHEN p_gifting_to IS NULL THEN 'standard' ELSE 'gift' END,
    p_gifting_to::integer,
    left(trim(p_special_requests), 500),
    CASE
      WHEN p_gifting_to IS NULL THEN NULL
      ELSE left(trim(p_gift_message), 500)
    END,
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

  PERFORM pg_advisory_xact_lock(hashtextextended('club-session-lifecycle', 0));

  DELETE FROM public."Item"
  WHERE "idOrder" IN (
    SELECT "idOrder"
    FROM public."Orders"
    WHERE status <> 10
  );

  DELETE FROM public."Orders"
  WHERE status <> 10;

  UPDATE public.club_sessions
  SET session_version = session_version + 1,
      is_active = false,
      updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;

  RETURN next_version;
END;
$$;

REVOKE ALL ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(uuid, jsonb, text, bigint, uuid, text)
  TO service_role;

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

  PERFORM pg_advisory_xact_lock(hashtextextended('club-session-lifecycle', 0));

  UPDATE public.club_sessions
  SET session_version = session_version + 1,
      is_active = true,
      updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;

  RETURN next_version;
END;
$$;

DROP FUNCTION IF EXISTS public.create_guest_order(uuid, jsonb, text, bigint, uuid);
