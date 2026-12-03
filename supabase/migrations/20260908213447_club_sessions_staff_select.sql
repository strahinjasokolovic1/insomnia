grant select on table public.club_sessions to authenticated;

drop policy if exists deny_club_sessions_access on public.club_sessions;

create policy dashboard_staff_select_club_sessions
  on public.club_sessions
  for select to authenticated
  using ((select private.is_dashboard_staff()));
