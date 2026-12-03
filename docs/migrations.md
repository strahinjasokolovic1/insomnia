# Database migrations

`supabase/migrations/` is the source of truth for the database schema. Every
file is named `<version>_<name>.sql`, where the version matches the row in
`supabase_migrations.schema_migrations` on the live project.

## Files whose version differs from the live project

The base tables (`Table`, `Orders`, `Item`, `Product`, `ProductCategory`,
`ProductHistory`, `User`) were created in the Supabase UI before migrations
were tracked. `20260801000000_baseline_schema.sql` recreates them and is a
no-op on the live project.

Three August files were applied to the live project in smaller steps with
other version numbers:

| File in the repo | Live versions |
| --- | --- |
| `20260825000000_security_hardening.sql` | `20260824225640`, `20260824225942`, `20260824231217`, `20260824231905`, `20260824232427`, `20260824232447`, `20260825005137` |
| `20260825010000_gift_order_privacy_and_lifecycle.sql` | `20260825210628`, `20260825214546` |
| `20260825020000_broadcast_club_session_end.sql` | `20260825224529` |

Before running `supabase db push` against the live project, align the history
once so the CLI does not try to apply these files again:

```bash
supabase migration repair --status applied 20260801000000 20260825000000 20260825010000 20260825020000
```

```bash
supabase migration repair --status reverted 20260824225640 20260824225942 20260824231217 20260824231905 20260824232427 20260824232447 20260825005137 20260825210628 20260825214546 20260825224529
```

After that, `supabase migration list` shows the same versions locally and
remotely.

## Deferred step after the dashboard deploy

Dashboard builds older than the `fix/bugfixes` branch read the `Table` table
with `select("*")`, which includes `pin_hash`. Once the new dashboard is
deployed, hide the PIN hashes from staff sessions:

```sql
REVOKE SELECT ON public."Table" FROM authenticated;
GRANT SELECT ("idTable", "waiterCall", uuid, username, party_photo, description, x, y, floor)
  ON public."Table" TO authenticated;
```

## Settings that are not in SQL

Enable leaked password protection in the Supabase dashboard under
Authentication → Sign In / Providers → Email.
