-- InternShipHub: login rate limiting (additive, safe to run more than once)
-- Stores only HMAC hashes of the email and client IP, never the plain values.
-- Rollback: DROP TABLE IF EXISTS public.login_attempts;  (only loses counters)
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.login_attempts (
  id           BIGSERIAL PRIMARY KEY,
  email_key    CHAR(64) NOT NULL,
  ip_key       CHAR(64),
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_email_time
  ON public.login_attempts (email_key, attempted_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_time
  ON public.login_attempts (ip_key, attempted_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_time
  ON public.login_attempts (attempted_at);

-- Stop if a table with this name but another structure already existed.
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'login_attempts'
        AND column_name IN ('id', 'email_key', 'ip_key', 'attempted_at')) <> 4 THEN
    RAISE EXCEPTION 'M3: login_attempts has an unexpected structure';
  END IF;
END $$;

COMMIT;
