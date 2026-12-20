-- InternShipHub: GUARDED, IDEMPOTENT repair for migration M1
-- (20261117_student_certificate_name_and_completion.sql)
--
-- Use this when a database is missing some or all M1 objects, for example when
-- the backend fails with:  column cert.certificate_full_name does not exist
-- It creates exactly the same objects as M1, adds a preflight, a postflight, a
-- lock timeout and one transaction. Nothing is dropped, rewritten or deleted;
-- existing rows are untouched (new columns start as NULL).
--
-- Safe to run more than once. If anything is unexpected it RAISES and the whole
-- transaction rolls back, leaving the database exactly as it was.
--
-- ROLLBACK (only loses data written to the NEW columns after this ran; deploy the
-- previous backend first). Do NOT run it if these columns existed before:
--   ALTER TABLE certificates  DROP COLUMN IF EXISTS certificate_full_name;
--   ALTER TABLE applications  DROP COLUMN IF EXISTS certificate_full_name,
--                             DROP COLUMN IF EXISTS internship_completed_by,
--                             DROP COLUMN IF EXISTS internship_completed_at;
--   DROP INDEX IF EXISTS idx_applications_completion;
-- For production, create a Neon branch (backup) before running.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public;

-- Preflight: stop without changing anything if the base tables are not as expected.
DO $$
DECLARE
  problems text;
BEGIN
  SELECT string_agg(r.t || '.' || r.c, ', ') INTO problems
  FROM (VALUES
    ('users', 'id', 'integer'),
    ('applications', 'id', 'integer'),
    ('applications', 'student_id', 'integer'),
    ('certificates', 'id', 'integer'),
    ('certificates', 'application_id', 'integer')
  ) AS r(t, c, typ)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns x
    WHERE x.table_schema = 'public' AND x.table_name = r.t
      AND x.column_name = r.c AND x.data_type = r.typ
  );

  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'M1 preflight failed, missing or different: %', problems;
  END IF;
END $$;

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS internship_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS internship_completed_by INTEGER REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS certificate_full_name VARCHAR(160);

ALTER TABLE certificates
  ADD COLUMN IF NOT EXISTS certificate_full_name VARCHAR(160);

CREATE INDEX IF NOT EXISTS idx_applications_completion
  ON applications (student_id, internship_completed_at);

-- Postflight: IF NOT EXISTS silently skips a column that already exists with a
-- different shape, so verify every object really is what the application needs.
DO $$
DECLARE
  problems text;
BEGIN
  SELECT string_agg(r.t || '.' || r.c, ', ') INTO problems
  FROM (VALUES
    ('applications', 'internship_completed_at', 'timestamp with time zone', NULL::int),
    ('applications', 'internship_completed_by', 'integer', NULL),
    ('applications', 'certificate_full_name', 'character varying', 160),
    ('certificates', 'certificate_full_name', 'character varying', 160)
  ) AS r(t, c, typ, len)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns x
    WHERE x.table_schema = 'public' AND x.table_name = r.t
      AND x.column_name = r.c AND x.data_type = r.typ
      AND x.is_nullable = 'YES'
      AND (r.len IS NULL OR x.character_maximum_length = r.len)
  );

  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'M1 postflight failed, missing or different: %', problems;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.conrelid = 'public.applications'::regclass
      AND c.confrelid = 'public.users'::regclass
      AND a.attname = 'internship_completed_by'
  ) THEN
    RAISE EXCEPTION 'M1: applications.internship_completed_by has no foreign key to users';
  END IF;

  IF to_regclass('public.idx_applications_completion') IS NULL THEN
    RAISE EXCEPTION 'M1: index idx_applications_completion is missing';
  END IF;
END $$;

COMMIT;
