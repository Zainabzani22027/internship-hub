# InternShipHub database

PostgreSQL. Local development uses a database named `internship_hub`; production uses Neon.

| File | Purpose |
|---|---|
| `schema.sql` | **Documentation** of the full structure after every migration. Structure only, no data. |
| `migrations/*.sql` | Additive, repeatable changes applied to an existing database. |

## New empty database

```bash
createdb internship_hub
psql -d internship_hub -v ON_ERROR_STOP=1 -f backend/database/schema.sql
```

`schema.sql` creates the tables but **no data**. Insert the internship categories yourself
(for example Computer Science, Information Technology, Software Engineering), then create
the first administrator with `node backend/src/createAdmin.js` (it reads the account details
from environment variables and never prints a password).

**Never run `schema.sql` against an existing database, especially production.**

## Existing database: migrations

Run only the files that are not applied yet, in this order. Every migration is additive
(no `DROP`, no data rewrite), runs in one transaction with a lock timeout, and can safely be run twice.

| Order | File | Adds |
|---|---|---|
| 1 | `20261117_student_certificate_name_and_completion.sql` | `applications.internship_completed_at/_by`, `certificate_full_name` columns |
| 2 | `20261201_password_reset_tokens.sql` | `password_reset_tokens` table (hashed one-time reset tokens) |
| 3 | `20261212_login_attempts.sql` | `login_attempts` table for login rate limiting (HMAC hashes only) |
| 4 | `20261212_notification_links_and_report_review.sql` | `notifications.link`, `reports.reviewed_by`, `reports.updated_at`, indexes |
| 1 (repair) | `20261216_m1_guarded_repair.sql` | Same objects as migration 1, with preflight/postflight checks and one transaction. Use it when a database is missing some or all of migration 1 (for example `column certificate_full_name does not exist`). |

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/database/migrations/<file>.sql
```

Take a backup (for Neon: create a branch) before running migrations on production.
Migration 4 stops without changes if `reports` or `notifications` do not have the expected columns.

The application also works **before** migrations 3 and 4 are applied: login rate limiting is
skipped (fail-open, with a warning in the logs) and notifications are stored without links.
Apply the migrations before deploying to get the full behaviour.

## Checking a database (read-only)

**Which database is this, and what is missing?** Run `node backend/database/run_readonly_audit.mjs` (credentials from `DATABASE_URL` or `DB_*`; never printed).
It opens a read-only session, prints the database name/schema, row counts and a users id/email checksum (to compare two databases), and then audits migrations 1-4 against the real tables, columns, constraints and indexes. There is **no migration history table**, so only the real schema counts. Migrations 3 and 4 fail open, so a missing one produces no visible error: always run this audit against the database the deployed backend uses.
**Is the live backend using this database?** Run `node backend/database/run_readonly_backend_link_test.mjs` (same connection rules). It calls the live `/api/health` (`SELECT NOW()` only) and watches this database for the backend's connection: POSITIVE means the backend's `DB_HOST` points here, NEGATIVE means a different database or branch. `run_readonly_runtime_match.mjs` is a second, independent check based on data the live backend wrote.

Apply a migration with `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <file>` (create a Neon branch first).

```sql
-- Which migrations are applied?
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='applications' AND column_name='internship_completed_at') AS m1,
  EXISTS (SELECT 1 FROM information_schema.tables  WHERE table_schema='public' AND table_name='password_reset_tokens') AS m2,
  EXISTS (SELECT 1 FROM information_schema.tables  WHERE table_schema='public' AND table_name='login_attempts') AS m3,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='notifications' AND column_name='link') AS m4;
```

To compare production with `schema.sql`, run `pg_dump --schema-only --no-owner` against it and diff the result.

## Notes

- Student, company and admin accounts are never deleted by the application; accounts are deactivated (`users.is_active`).
- `reports.status` is limited by a CHECK constraint to `PENDING`, `REVIEWED`, `RESOLVED`, `DISMISSED`.
- A report about an internship has `reported_user_id IS NULL`; a report about a company stores the company's user in `reported_user_id`.
