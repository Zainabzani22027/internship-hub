-- InternShipHub: READ-ONLY audit of migrations M1-M4 against a database.
-- Contains only SELECT statements: nothing is created, changed or deleted.
-- Source of truth: backend/database/migrations/*.sql
--   M1 = 20261117_student_certificate_name_and_completion.sql
--   M2 = 20261201_password_reset_tokens.sql
--   M3 = 20261212_login_attempts.sql
--   M4 = 20261212_notification_links_and_report_review.sql
--
-- Output: first the SUMMARY rows (one per migration), then every checked item.
--   kind   CREATES = something the migration creates; PREREQ = something the migration needs to already exist
--   status OK | MISSING | MISMATCH (exists but differs from the migration file)
-- Summary: COMPLETE (every CREATES item OK), MISSING (no CREATES item exists),
--          PARTIAL (some exist, some missing or different), and
--          "BLOCKED: prerequisite failed" if a PREREQ item is missing/different.

WITH expected_columns (migration, tbl, col, data_type, max_len, nullable, default_regex, kind) AS (
  VALUES
  -- M1 -----------------------------------------------------------------
  ('M1','applications','internship_completed_at','timestamp with time zone',NULL::int,'YES',NULL,'CREATES'),
  ('M1','applications','internship_completed_by','integer',NULL,'YES',NULL,'CREATES'),
  ('M1','applications','certificate_full_name','character varying',160,'YES',NULL,'CREATES'),
  ('M1','certificates','certificate_full_name','character varying',160,'YES',NULL,'CREATES'),
  ('M1','users','id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M1','applications','student_id','integer',NULL,'NO',NULL,'PREREQ'),
  -- M2 -----------------------------------------------------------------
  ('M2','password_reset_tokens','id','integer',NULL,'NO','^nextval','CREATES'),
  ('M2','password_reset_tokens','user_id','integer',NULL,'NO',NULL,'CREATES'),
  ('M2','password_reset_tokens','token_hash','character',64,'NO',NULL,'CREATES'),
  ('M2','password_reset_tokens','expires_at','timestamp with time zone',NULL,'NO',NULL,'CREATES'),
  ('M2','password_reset_tokens','used_at','timestamp with time zone',NULL,'YES',NULL,'CREATES'),
  ('M2','password_reset_tokens','created_at','timestamp with time zone',NULL,'NO','(CURRENT_TIMESTAMP|now\(\))','CREATES'),
  ('M2','users','id','integer',NULL,NULL,NULL,'PREREQ'),
  -- M3 -----------------------------------------------------------------
  ('M3','login_attempts','id','bigint',NULL,'NO','^nextval','CREATES'),
  ('M3','login_attempts','email_key','character',64,'NO',NULL,'CREATES'),
  ('M3','login_attempts','ip_key','character',64,'YES',NULL,'CREATES'),
  ('M3','login_attempts','attempted_at','timestamp with time zone',NULL,'NO','(CURRENT_TIMESTAMP|now\(\))','CREATES'),
  -- M4: columns it adds --------------------------------------------------
  ('M4','notifications','link','character varying',255,'YES',NULL,'CREATES'),
  ('M4','reports','reviewed_by','integer',NULL,'YES',NULL,'CREATES'),
  ('M4','reports','updated_at','timestamp without time zone',NULL,'YES','(CURRENT_TIMESTAMP|now\(\))','CREATES'),
  -- M4: columns its preflight requires -----------------------------------
  ('M4','users','id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','internships','id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','user_id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','title','character varying',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','message','text',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','notification_type','character varying',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','is_read','boolean',NULL,NULL,NULL,'PREREQ'),
  ('M4','notifications','created_at','timestamp without time zone',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','reporter_user_id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','reported_user_id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','internship_id','integer',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','reason','character varying',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','description','text',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','status','character varying',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','admin_note','text',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','created_at','timestamp without time zone',NULL,NULL,NULL,'PREREQ'),
  ('M4','reports','resolved_at','timestamp without time zone',NULL,NULL,NULL,'PREREQ')
),
column_rows AS (
  SELECT
    e.migration,
    e.kind,
    'column ' || e.tbl || '.' || e.col AS item,
    e.data_type || COALESCE('(' || e.max_len || ')', '')
      || COALESCE(', nullable=' || e.nullable, '')
      || COALESCE(', default~' || e.default_regex, '') AS expected,
    CASE WHEN c.column_name IS NULL THEN '(not found)'
         ELSE c.data_type || COALESCE('(' || c.character_maximum_length || ')', '')
              || ', nullable=' || c.is_nullable
              || ', default=' || COALESCE(c.column_default, 'none') END AS actual,
    CASE
      WHEN c.column_name IS NULL THEN 'MISSING'
      WHEN c.data_type = e.data_type
       AND (e.max_len IS NULL OR c.character_maximum_length = e.max_len)
       AND (e.nullable IS NULL OR c.is_nullable = e.nullable)
       AND (e.default_regex IS NULL OR COALESCE(c.column_default, '') ~ e.default_regex)
      THEN 'OK' ELSE 'MISMATCH'
    END AS status
  FROM expected_columns e
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public' AND c.table_name = e.tbl AND c.column_name = e.col
),
-- constraints (primary key, unique, foreign keys) ------------------------------
constraint_rows AS (
  SELECT 'M1' AS migration, 'CREATES' AS kind,
         'foreign key applications.internship_completed_by -> users(id)' AS item,
         'FK, ON DELETE NO ACTION' AS expected,
         COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
            WHERE c.contype = 'f' AND c.conrelid = to_regclass('public.applications')
              AND c.confrelid = to_regclass('public.users') AND a.attname = 'internship_completed_by' LIMIT 1),
            '(not found)') AS actual,
         CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
            WHERE c.contype = 'f' AND c.conrelid = to_regclass('public.applications')
              AND c.confrelid = to_regclass('public.users') AND a.attname = 'internship_completed_by'
              AND c.confdeltype = 'a') THEN 'OK'
              WHEN EXISTS (SELECT 1 FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
            WHERE c.contype = 'f' AND c.conrelid = to_regclass('public.applications')
              AND c.confrelid = to_regclass('public.users') AND a.attname = 'internship_completed_by')
              THEN 'MISMATCH' ELSE 'MISSING' END AS status
  UNION ALL
  SELECT 'M2','CREATES','primary key password_reset_tokens(id)','PRIMARY KEY (id)',
    COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
      WHERE c.contype='p' AND c.conrelid = to_regclass('public.password_reset_tokens') LIMIT 1),'(not found)'),
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='p' AND c.conrelid = to_regclass('public.password_reset_tokens') AND a.attname='id' AND array_length(c.conkey,1)=1)
      THEN 'OK' ELSE 'MISSING' END
  UNION ALL
  SELECT 'M2','CREATES','foreign key password_reset_tokens.user_id -> users(id)','FK, ON DELETE CASCADE',
    COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='f' AND c.conrelid = to_regclass('public.password_reset_tokens')
        AND c.confrelid = to_regclass('public.users') AND a.attname='user_id' LIMIT 1),'(not found)'),
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype='f' AND c.conrelid = to_regclass('public.password_reset_tokens')
          AND c.confrelid = to_regclass('public.users') AND a.attname='user_id' AND c.confdeltype='c') THEN 'OK'
         WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype='f' AND c.conrelid = to_regclass('public.password_reset_tokens')
          AND c.confrelid = to_regclass('public.users') AND a.attname='user_id') THEN 'MISMATCH' ELSE 'MISSING' END
  UNION ALL
  SELECT 'M2','CREATES','unique token_hash','UNIQUE (token_hash)',
    COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='u' AND c.conrelid = to_regclass('public.password_reset_tokens') AND a.attname='token_hash' LIMIT 1),'(not found)'),
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='u' AND c.conrelid = to_regclass('public.password_reset_tokens') AND a.attname='token_hash' AND array_length(c.conkey,1)=1)
      THEN 'OK' ELSE 'MISSING' END
  UNION ALL
  SELECT 'M3','CREATES','primary key login_attempts(id)','PRIMARY KEY (id)',
    COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
      WHERE c.contype='p' AND c.conrelid = to_regclass('public.login_attempts') LIMIT 1),'(not found)'),
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='p' AND c.conrelid = to_regclass('public.login_attempts') AND a.attname='id' AND array_length(c.conkey,1)=1)
      THEN 'OK' ELSE 'MISSING' END
  UNION ALL
  SELECT 'M4','CREATES','foreign key reports.reviewed_by -> users(id)','FK, ON DELETE SET NULL',
    COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype='f' AND c.conrelid = to_regclass('public.reports')
        AND c.confrelid = to_regclass('public.users') AND a.attname='reviewed_by' LIMIT 1),'(not found)'),
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype='f' AND c.conrelid = to_regclass('public.reports')
          AND c.confrelid = to_regclass('public.users') AND a.attname='reviewed_by' AND c.confdeltype='n') THEN 'OK'
         WHEN EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype='f' AND c.conrelid = to_regclass('public.reports')
          AND c.confrelid = to_regclass('public.users') AND a.attname='reviewed_by') THEN 'MISMATCH' ELSE 'MISSING' END
),
-- indexes ----------------------------------------------------------------------
expected_indexes (migration, tbl, idx, cols_regex, cols_text) AS (
  VALUES
  ('M1','applications','idx_applications_completion','\(student_id, internship_completed_at\)$','(student_id, internship_completed_at)'),
  ('M2','password_reset_tokens','idx_password_reset_tokens_user','\(user_id, created_at\)$','(user_id, created_at)'),
  ('M2','password_reset_tokens','idx_password_reset_tokens_expires','\(expires_at\)$','(expires_at)'),
  ('M3','login_attempts','idx_login_attempts_email_time','\(email_key, attempted_at\)$','(email_key, attempted_at)'),
  ('M3','login_attempts','idx_login_attempts_ip_time','\(ip_key, attempted_at\)$','(ip_key, attempted_at)'),
  ('M3','login_attempts','idx_login_attempts_time','\(attempted_at\)$','(attempted_at)'),
  ('M4','reports','idx_reports_status_created','\(status, created_at DESC\)$','(status, created_at DESC)'),
  ('M4','reports','idx_reports_reporter','\(reporter_user_id, created_at\)$','(reporter_user_id, created_at)'),
  ('M4','notifications','idx_notifications_user_time','\(user_id, created_at DESC\)$','(user_id, created_at DESC)')
),
index_rows AS (
  SELECT e.migration, 'CREATES' AS kind,
         'index ' || e.idx AS item,
         'on ' || e.tbl || ' ' || e.cols_text AS expected,
         COALESCE(i.indexdef, '(not found)') AS actual,
         CASE WHEN i.indexname IS NULL THEN 'MISSING'
              WHEN i.tablename = e.tbl AND i.indexdef ~ e.cols_regex THEN 'OK'
              ELSE 'MISMATCH' END AS status
  FROM expected_indexes e
  LEFT JOIN pg_indexes i ON i.schemaname = 'public' AND i.indexname = e.idx
),
all_rows AS (
  SELECT * FROM column_rows
  UNION ALL SELECT * FROM constraint_rows
  UNION ALL SELECT * FROM index_rows
),
summary AS (
  SELECT
    migration,
    CASE
      WHEN COUNT(*) FILTER (WHERE kind = 'PREREQ' AND status <> 'OK') > 0
           AND COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'OK') < COUNT(*) FILTER (WHERE kind = 'CREATES')
        THEN 'BLOCKED: prerequisite failed (see PREREQ rows)'
      WHEN COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'OK') = COUNT(*) FILTER (WHERE kind = 'CREATES')
        THEN 'COMPLETE'
      WHEN COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'OK') = 0
       AND COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'MISMATCH') = 0
        THEN 'MISSING'
      ELSE 'PARTIAL'
    END AS result,
    COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'OK') || ' of '
      || COUNT(*) FILTER (WHERE kind = 'CREATES') || ' items OK, '
      || COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'MISSING') || ' missing, '
      || COUNT(*) FILTER (WHERE kind = 'CREATES' AND status = 'MISMATCH') || ' different' AS detail
  FROM all_rows
  GROUP BY migration
)
SELECT migration, kind, item, expected, actual, status
FROM (
  SELECT migration, 'SUMMARY' AS kind, result AS item, detail AS expected, '' AS actual, '' AS status, 0 AS sort_order
  FROM summary
  UNION ALL
  SELECT migration, kind, item, expected, actual, status, CASE kind WHEN 'CREATES' THEN 1 ELSE 2 END
  FROM all_rows
) report
ORDER BY migration, sort_order, item;
