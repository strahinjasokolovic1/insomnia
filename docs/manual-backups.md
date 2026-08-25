# Manual database backups

The repository includes a manually triggered GitHub Actions workflow at
`.github/workflows/manual-supabase-backup.yml`. It creates an encrypted
PostgreSQL dump and stores it as a GitHub Actions artifact for 90 days.

## One-time setup

1. Add these GitHub repository secrets:

   - `SUPABASE_DB_URL`: the Supabase direct database connection string
   - `BACKUP_ENCRYPTION_KEY`: a long random passphrase kept separately from GitHub

Never use the public Supabase URL, publishable key, or service-role key as
`SUPABASE_DB_URL`. The workflow needs the database connection string/password.

## Taking a backup

In GitHub, open **Actions → Manual Supabase backup → Run workflow**. Run it
before migrations, destructive maintenance, or important club events.

The workflow does not run continuously. A failed run is reported by GitHub
Actions notifications. Keep the encryption passphrase in a password manager;
without it, the artifact cannot be restored. Download important artifacts to
your own encrypted computer or external drive before they expire.

This is a logical backup, not point-in-time recovery. It protects against
accidental deletion and application bugs, but changes after the last backup
are not recoverable.
