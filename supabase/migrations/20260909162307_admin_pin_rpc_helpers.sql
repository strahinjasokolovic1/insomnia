create or replace function private.admin_pin_hash_for_email(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select pin_hash
  from private.dashboard_staff_allowlist
  where email = lower(p_email);
$$;

create or replace function private.admin_pin_hash_set(p_email text, p_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.dashboard_staff_allowlist
  set pin_hash = p_hash
  where email = lower(p_email);
$$;

create or replace function public.admin_pin_hash_for_email(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.admin_pin_hash_for_email(p_email);
$$;

create or replace function public.admin_pin_hash_set(p_email text, p_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.admin_pin_hash_set(p_email, p_hash);
$$;

revoke all on function public.admin_pin_hash_for_email(text) from public, anon, authenticated;
revoke all on function public.admin_pin_hash_set(text, text) from public, anon, authenticated;
grant execute on function public.admin_pin_hash_for_email(text) to service_role;
grant execute on function public.admin_pin_hash_set(text, text) to service_role;
grant execute on function private.admin_pin_hash_for_email(text) to postgres, service_role;
grant execute on function private.admin_pin_hash_set(text, text) to postgres, service_role;
