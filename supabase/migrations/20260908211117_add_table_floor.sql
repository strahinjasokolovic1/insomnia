alter table public."Table"
  add column if not exists floor smallint not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'table_floor_nonneg'
  ) then
    alter table public."Table"
      add constraint table_floor_nonneg check (floor >= 0);
  end if;
end $$;

comment on column public."Table".floor is '0 = garden/basta, 1+ = floor number';
comment on column public."Table".x is 'Horizontal position on the floor map, percent 0-100';
comment on column public."Table".y is 'Vertical position on the floor map, percent 0-100';
