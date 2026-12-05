-- Social layer for guests: a mood next to the status text, the time a table
-- last changed its profile (for the "unseen story" ring), one reaction from
-- the recipient on each gift, and tonight's order counts per product.
--
-- Broadcasts carry no row data. Clients refetch through the edge functions,
-- the same way the catalog and waiter pings work.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public."Table"
  ADD COLUMN IF NOT EXISTS mood text,
  ADD COLUMN IF NOT EXISTS profile_updated_at timestamptz;

ALTER TABLE public."Table" DROP CONSTRAINT IF EXISTS "Table_mood_check";
ALTER TABLE public."Table"
  ADD CONSTRAINT "Table_mood_check"
  CHECK (mood IS NULL OR mood IN ('palimo', 'plesemo', 'rodjendan', 'slavimo', 'chill', 'upoznajmo'));

ALTER TABLE public."Orders"
  ADD COLUMN IF NOT EXISTS "giftReaction" text,
  ADD COLUMN IF NOT EXISTS "giftReactionAt" timestamptz;

ALTER TABLE public."Orders" DROP CONSTRAINT IF EXISTS "Orders_giftReaction_check";
ALTER TABLE public."Orders"
  ADD CONSTRAINT "Orders_giftReaction_check"
  CHECK (
    "giftReaction" IS NULL
    OR ("orderKind" = 'gift' AND "giftReaction" IN ('fire', 'cheers', 'love', 'thanks'))
  );

-- ---------------------------------------------------------------------------
-- 2. Profile changes: stamp the time and ping every guest
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.touch_table_profile()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (NEW.username, NEW.description, NEW.party_photo, NEW.mood)
     IS DISTINCT FROM (OLD.username, OLD.description, OLD.party_photo, OLD.mood) THEN
    NEW.profile_updated_at := CASE
      WHEN NEW.username IS NULL AND NEW.description IS NULL
        AND NEW.party_photo IS NULL AND NEW.mood IS NULL THEN NULL
      ELSE now()
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS table_touch_profile ON public."Table";
CREATE TRIGGER table_touch_profile
BEFORE UPDATE OF username, description, party_photo, mood ON public."Table"
FOR EACH ROW
EXECUTE FUNCTION private.touch_table_profile();

CREATE OR REPLACE FUNCTION public.broadcast_leaderboard_refresh()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object('reason', 'profile'),
    'refresh',
    'leaderboard',
    false
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS table_broadcast_leaderboard ON public."Table";
CREATE TRIGGER table_broadcast_leaderboard
AFTER UPDATE OF username, description, party_photo, mood ON public."Table"
FOR EACH ROW
WHEN (
  (NEW.username, NEW.description, NEW.party_photo, NEW.mood)
  IS DISTINCT FROM (OLD.username, OLD.description, OLD.party_photo, OLD.mood)
)
EXECUTE FUNCTION public.broadcast_leaderboard_refresh();

-- ---------------------------------------------------------------------------
-- 3. Gifts and reactions: ping the table that should hear about it
-- ---------------------------------------------------------------------------
-- Topic gifts:<table uuid>. The uuid is the one in the table's QR code, the
-- same scope as the existing table:<uuid> waiter channel.
CREATE OR REPLACE FUNCTION public.broadcast_gift_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_target_uuid uuid;
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT uuid INTO v_target_uuid FROM public."Table" WHERE "idTable" = NEW."recipientTableId";
    v_event := 'gift';
  ELSE
    SELECT uuid INTO v_target_uuid FROM public."Table" WHERE "idTable" = NEW."idTable";
    v_event := 'reaction';
  END IF;

  IF v_target_uuid IS NOT NULL THEN
    PERFORM realtime.send(
      jsonb_build_object('reason', v_event),
      v_event,
      'gifts:' || v_target_uuid::text,
      false
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_broadcast_gift ON public."Orders";
CREATE TRIGGER orders_broadcast_gift
AFTER INSERT ON public."Orders"
FOR EACH ROW
WHEN (NEW."orderKind" = 'gift' AND NEW."recipientTableId" IS NOT NULL)
EXECUTE FUNCTION public.broadcast_gift_event();

DROP TRIGGER IF EXISTS orders_broadcast_gift_reaction ON public."Orders";
CREATE TRIGGER orders_broadcast_gift_reaction
AFTER UPDATE OF "giftReaction" ON public."Orders"
FOR EACH ROW
WHEN (NEW."giftReaction" IS DISTINCT FROM OLD."giftReaction" AND NEW."giftReaction" IS NOT NULL)
EXECUTE FUNCTION public.broadcast_gift_event();

REVOKE ALL ON FUNCTION public.broadcast_leaderboard_refresh() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.broadcast_gift_event() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Tonight's order counts per product (edge functions only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_tonight_product_counts(p_session_version bigint)
RETURNS TABLE ("idProduct" bigint, total bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT i."idProduct", sum(i.quantity)::bigint
  FROM public."Orders" o
  JOIN public."Item" i ON i."idOrder" = o."idOrder"
  WHERE o.session_version = p_session_version
  GROUP BY i."idProduct";
$$;

REVOKE ALL ON FUNCTION public.guest_tonight_product_counts(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_tonight_product_counts(bigint) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Ending the night also clears moods and reactions
-- ---------------------------------------------------------------------------
-- Same end_club_session() as 20261204164519_end_session_clears_gift_messages,
-- plus mood and the gift reaction.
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

  UPDATE public."Orders"
  SET "giftMessage" = NULL, "giftReaction" = NULL, "giftReactionAt" = NULL
  WHERE "giftMessage" IS NOT NULL OR "giftReaction" IS NOT NULL;

  UPDATE public."Table"
  SET "waiterCall" = false, username = NULL, description = NULL, party_photo = NULL, mood = NULL
  WHERE "waiterCall" IS TRUE OR username IS NOT NULL OR description IS NOT NULL
    OR party_photo IS NOT NULL OR mood IS NOT NULL;

  UPDATE public.club_sessions
  SET session_version = session_version + 1, is_active = false, updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;

  RETURN next_version;
END;
$$;
REVOKE ALL ON FUNCTION public.end_club_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_club_session() TO authenticated;
