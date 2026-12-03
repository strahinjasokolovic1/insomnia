alter table private.dashboard_staff_allowlist
  add column if not exists pin_hash text;

alter table public.club_sessions
  add column if not exists max_floor smallint not null default 2;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'club_sessions_max_floor_min'
  ) then
    alter table public.club_sessions
      add constraint club_sessions_max_floor_min check (max_floor >= 2);
  end if;
end $$;

update public.club_sessions
set max_floor = greatest(
  2,
  coalesce((select max(floor)::integer from public."Table"), 2)
)
where id = true;
