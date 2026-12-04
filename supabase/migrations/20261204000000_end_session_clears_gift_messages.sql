-- Ending the night also clears private gift messages.
--
-- Same end_club_session() as 20261203155153_night_scope_stats_and_hardening,
-- plus one step: finished orders stay for the sales statistics, but the text
-- of a gift message is only meant for the night it was sent, so it is removed.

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

  UPDATE public."Orders" SET "giftMessage" = NULL WHERE "giftMessage" IS NOT NULL;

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
