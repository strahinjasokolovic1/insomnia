-- Ending the night wipes everything social about it.
--
-- The live database already resets table profiles (username, description,
-- party_photo) inside end_club_session(), but that logic was never captured in
-- a migration, so the repository had drifted from production. This migration
-- records it and also clears private gift messages. Finished orders stay for
-- the sales statistics; only the message text is removed.
--
-- The public image files in the party-photos bucket cannot be removed from
-- SQL; the dashboard's end-club-session edge function empties the bucket.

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
  WHERE "idOrder" IN (SELECT "idOrder" FROM public."Orders" WHERE status <> 10);

  DELETE FROM public."Orders"
  WHERE status <> 10;

  -- Gift messages are private and only meant for the night they were sent.
  UPDATE public."Orders"
  SET "giftMessage" = NULL
  WHERE "giftMessage" IS NOT NULL;

  UPDATE public."Table"
  SET "waiterCall" = false,
      username = NULL,
      description = NULL,
      party_photo = NULL
  WHERE "waiterCall" IS TRUE
     OR username IS NOT NULL
     OR description IS NOT NULL
     OR party_photo IS NOT NULL;

  UPDATE public.club_sessions
  SET session_version = session_version + 1,
      is_active = false,
      updated_at = now()
  WHERE id = true
  RETURNING session_version INTO next_version;

  RETURN next_version;
END;
$$;
