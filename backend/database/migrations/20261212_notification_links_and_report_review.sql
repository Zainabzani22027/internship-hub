-- InternShipHub: notification links and report review tracking
-- Additive and safe to run more than once. Nothing is dropped or rewritten.
--
-- Rollback (loses ONLY the data in the new columns; revert the code first):
--   DROP INDEX IF EXISTS idx_notifications_user_time, idx_reports_reporter,
--                        idx_reports_status_created;
--   ALTER TABLE reports DROP COLUMN IF EXISTS updated_at,
--                       DROP COLUMN IF EXISTS reviewed_by;
--   ALTER TABLE notifications DROP COLUMN IF EXISTS link;
-- Do not run the rollback if these columns existed before this migration.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public;

-- Preflight: stop without changing anything if the tables are not as expected.
DO $$
DECLARE
  problems text;
BEGIN
  SELECT string_agg(r.t || '.' || r.c, ', ') INTO problems
  FROM (VALUES
    ('users', 'id', 'integer'),
    ('internships', 'id', 'integer'),
    ('notifications', 'id', 'integer'),
    ('notifications', 'user_id', 'integer'),
    ('notifications', 'title', 'character varying'),
    ('notifications', 'message', 'text'),
    ('notifications', 'notification_type', 'character varying'),
    ('notifications', 'is_read', 'boolean'),
    ('notifications', 'created_at', 'timestamp without time zone'),
    ('reports', 'id', 'integer'),
    ('reports', 'reporter_user_id', 'integer'),
    ('reports', 'reported_user_id', 'integer'),
    ('reports', 'internship_id', 'integer'),
    ('reports', 'reason', 'character varying'),
    ('reports', 'description', 'text'),
    ('reports', 'status', 'character varying'),
    ('reports', 'admin_note', 'text'),
    ('reports', 'created_at', 'timestamp without time zone'),
    ('reports', 'resolved_at', 'timestamp without time zone')
  ) AS r(t, c, typ)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns x
    WHERE x.table_schema = 'public' AND x.table_name = r.t
      AND x.column_name = r.c AND x.data_type = r.typ
  );

  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'M4 preflight failed, missing or different: %', problems;
  END IF;
END $$;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link VARCHAR(255);

ALTER TABLE reports
  ADD COLUMN IF NOT EXISTS reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMP;

-- Default set separately so existing reports do not get a false "updated" time.
ALTER TABLE reports ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_reports_status_created
  ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reporter
  ON reports (reporter_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_time
  ON notifications (user_id, created_at DESC);

-- Postflight: make sure IF NOT EXISTS did not skip a column of the wrong shape.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.conrelid = 'public.reports'::regclass
      AND c.confrelid = 'public.users'::regclass
      AND a.attname = 'reviewed_by'
  ) THEN
    RAISE EXCEPTION 'M4: reports.reviewed_by has no foreign key to users';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications'
      AND column_name = 'link' AND data_type = 'character varying'
  ) THEN
    RAISE EXCEPTION 'M4: notifications.link has an unexpected type';
  END IF;
END $$;

COMMIT;
