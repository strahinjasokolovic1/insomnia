-- Notify connected guests when staff ends the club session.

CREATE OR REPLACE FUNCTION public.broadcast_club_session_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object(
      'is_active', NEW.is_active,
      'session_version', NEW.session_version
    ),
    'status',
    'club-session',
    false
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS club_session_status_broadcast ON public.club_sessions;
CREATE TRIGGER club_session_status_broadcast
AFTER UPDATE OF is_active, session_version ON public.club_sessions
FOR EACH ROW
WHEN (
  OLD.is_active IS DISTINCT FROM NEW.is_active
  OR OLD.session_version IS DISTINCT FROM NEW.session_version
)
EXECUTE FUNCTION public.broadcast_club_session_status();

REVOKE EXECUTE ON FUNCTION public.broadcast_club_session_status() FROM PUBLIC, anon, authenticated;
