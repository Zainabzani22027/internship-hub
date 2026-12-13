import crypto from "crypto";
import net from "net";

import pool from "../config/db.js";

/*
|--------------------------------------------------------------------------
| LOGIN RATE LIMITING
|--------------------------------------------------------------------------
| Database backed (Vercel functions share no memory) and concurrency safe:
| every email/password attempt RESERVES a row in login_attempts before the
| password is checked, under a PostgreSQL advisory lock, so parallel
| requests cannot slip past the limit. A correct password removes the
| email's recorded failures.
|
| Limits per 15 minutes:
|   - 5 attempts for the same email from the same client IP
|   - 20 attempts for the same email from any IP
|   - 30 attempts from the same client IP
| Using the email+IP pair for the strict limit means a stranger cannot lock
| a real user out of their own account by typing wrong passwords.
|
| Privacy: emails and IPs are stored only as HMAC-SHA256 values computed
| with a key derived (HKDF) from JWT_SECRET, never as plain text.
|
| Fail-open: if the table is missing or the database errors, a warning
| (error code only) is logged and login continues normally.
|--------------------------------------------------------------------------
*/

export const LOGIN_WINDOW_MINUTES = 15;
export const LIMIT_PER_EMAIL_AND_IP = 5;
export const LIMIT_PER_EMAIL = 20;
export const LIMIT_PER_IP = 30;

const KEY_INFO = "internship-hub/login-rate-limit/v1";

let cachedKey = null;
let cachedSecret = null;

const getKey = () => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }

  if (!cachedKey || cachedSecret !== secret) {
    cachedKey = Buffer.from(
      crypto.hkdfSync(
        "sha256",
        secret,
        Buffer.alloc(0),
        KEY_INFO,
        32
      )
    );
    cachedSecret = secret;
  }

  return cachedKey;
};

const hmac = (label, value) =>
  crypto
    .createHmac("sha256", getKey())
    .update(`${label}:${value}`)
    .digest("hex");

export const emailKey = (email) =>
  hmac("email", String(email).trim().toLowerCase());

/*
|--------------------------------------------------------------------------
| CLIENT IP
|--------------------------------------------------------------------------
| On Vercel the platform overwrites X-Forwarded-For with the real client
| address and does not forward client-supplied values. Everywhere else
| (local development) the socket address is used and forwarding headers
| are ignored, so they cannot be spoofed. Private, loopback and unknown
| addresses are not rate limited by IP (they would be shared by everyone).
| IPv6 addresses are grouped by their /64 network.
|--------------------------------------------------------------------------
*/

const isPublicIPv4 = (ip) => {
  const [a, b] = ip.split(".").map(Number);

  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
};

const expandIPv6 = (ip) => {
  let address = ip.split("%")[0].toLowerCase();

  // Embedded IPv4 (::ffff:1.2.3.4) is handled by the caller.
  const halves = address.split("::");
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];

  const missing = 8 - head.length - tail.length;

  return [
    ...head,
    ...Array(halves.length === 2 ? missing : 0).fill("0"),
    ...tail,
  ].map((group) => group.padStart(4, "0"));
};

export const normalizeClientIp = (raw) => {
  if (typeof raw !== "string") return null;

  let ip = raw.trim();

  if (ip.toLowerCase().startsWith("::ffff:") && net.isIPv4(ip.slice(7))) {
    ip = ip.slice(7);
  }

  if (net.isIPv4(ip)) {
    return isPublicIPv4(ip) ? ip : null;
  }

  if (net.isIPv6(ip)) {
    const groups = expandIPv6(ip);

    if (groups.length !== 8) return null;

    const first = parseInt(groups[0], 16);

    // ::, ::1, fc00::/7 (private), fe80::/10 (link-local), ff00::/8
    const isUnspecifiedOrLoopback = groups
      .slice(0, 7)
      .every((group) => group === "0000");
    const isPrivate =
      (first & 0xfe00) === 0xfc00 ||
      (first & 0xffc0) === 0xfe80 ||
      (first & 0xff00) === 0xff00;

    if (isUnspecifiedOrLoopback || isPrivate) return null;

    return `${groups.slice(0, 4).join(":")}::/64`;
  }

  return null;
};

export const getClientIp = (req) => {
  if (process.env.VERCEL) {
    const forwarded = req.headers["x-forwarded-for"];
    const first = String(
      Array.isArray(forwarded) ? forwarded[0] : forwarded || ""
    )
      .split(",")[0];

    return normalizeClientIp(first);
  }

  return normalizeClientIp(req.socket?.remoteAddress);
};

export const ipKey = (ip) => (ip ? hmac("ip", ip) : null);

const WINDOW_SQL = `${LOGIN_WINDOW_MINUTES} minutes`;

const HEX_KEY = /^[0-9a-f]{64}$/;

/*
| Works out when the lock ends (informational, runs only for blocked
| requests and needs no lock).
*/
const getRetryAfterSeconds = async (eKey, iKey) => {
  const counts = await pool.query(
    `
    SELECT
      COUNT(*) FILTER (
        WHERE email_key = $1::char(64) AND ip_key IS NOT DISTINCT FROM $2::char(64)
      )::int AS pair_count,
      COUNT(*) FILTER (WHERE email_key = $1::char(64))::int AS email_count,
      COUNT(*) FILTER (WHERE ip_key = $2::char(64))::int AS ip_count
    FROM login_attempts
    WHERE attempted_at > CURRENT_TIMESTAMP - $3::interval
      AND (email_key = $1::char(64) OR ip_key = $2::char(64))
    `,
    [eKey, iKey, WINDOW_SQL]
  );

  const { pair_count, email_count, ip_count } = counts.rows[0];

  const rules = [
    {
      count: pair_count,
      limit: LIMIT_PER_EMAIL_AND_IP,
      where:
        "email_key = $1::char(64) AND ip_key IS NOT DISTINCT FROM $2::char(64)",
      params: [eKey, iKey],
    },
    {
      count: email_count,
      limit: LIMIT_PER_EMAIL,
      where: "email_key = $1::char(64)",
      params: [eKey],
    },
    {
      count: ip_count,
      limit: LIMIT_PER_IP,
      where: "ip_key = $1::char(64)",
      params: [iKey],
    },
  ].filter((rule) => rule.count >= rule.limit);

  let retryAfterSeconds = 60;

  for (const rule of rules) {
    // The lock ends when the row that puts the count over the limit
    // leaves the 15 minute window.
    const result = await pool.query(
      `
      SELECT GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (
          attempted_at + $${rule.params.length + 1}::interval - CURRENT_TIMESTAMP
        )))
      )::int AS seconds
      FROM login_attempts
      WHERE ${rule.where}
        AND attempted_at > CURRENT_TIMESTAMP - $${rule.params.length + 1}::interval
      ORDER BY attempted_at ASC
      OFFSET $${rule.params.length + 2}
      LIMIT 1
      `,
      [...rule.params, WINDOW_SQL, rule.count - rule.limit]
    );

    retryAfterSeconds =
      rules[0] === rule
        ? result.rows[0]?.seconds || 60
        : Math.max(retryAfterSeconds, result.rows[0]?.seconds || 60);
  }

  return retryAfterSeconds;
};

/*
|--------------------------------------------------------------------------
| RESERVE AN ATTEMPT
|--------------------------------------------------------------------------
| Returns:
|   { blocked: true, retryAfterSeconds }  too many attempts
|   { blocked: false, attemptId }         attempt recorded
|   { blocked: false, attemptId: null }   limiter unavailable (fail-open)
|
| The lock, the count and the insert are sent to PostgreSQL as ONE batch
| (one round trip, one implicit transaction). The lock is therefore held
| only while the database itself works, never while this server is busy,
| so parallel requests are counted exactly and cannot time out waiting.
| The only values placed into the SQL text are 64-character hex strings
| produced by our own HMAC (checked below), so nothing user-controlled can
| reach the statement.
|--------------------------------------------------------------------------
*/

export const reserveLoginAttempt = async (email, req) => {
  try {
    const eKey = emailKey(email);
    const iKey = ipKey(getClientIp(req));

    if (!HEX_KEY.test(eKey) || (iKey !== null && !HEX_KEY.test(iKey))) {
      throw new Error("Unexpected key format.");
    }

    const E = `'${eKey}'::char(64)`;
    const I = iKey ? `'${iKey}'::char(64)` : "NULL::char(64)";

    const results = await pool.query(`
      SET LOCAL lock_timeout = '3s';
      SET LOCAL statement_timeout = '5s';
      SELECT pg_advisory_xact_lock(hashtextextended('login-email:${eKey}', 0));
      ${
        iKey
          ? `SELECT pg_advisory_xact_lock(hashtextextended('login-ip:${iKey}', 0));`
          : "SELECT 1;"
      }
      WITH recent AS (
        SELECT
          COUNT(*) FILTER (
            WHERE email_key = ${E} AND ip_key IS NOT DISTINCT FROM ${I}
          )::int AS pair_count,
          COUNT(*) FILTER (WHERE email_key = ${E})::int AS email_count,
          COUNT(*) FILTER (WHERE ip_key = ${I})::int AS ip_count
        FROM login_attempts
        WHERE attempted_at > CURRENT_TIMESTAMP - INTERVAL '${WINDOW_SQL}'
          AND (email_key = ${E} OR ip_key = ${I})
      )
      INSERT INTO login_attempts (email_key, ip_key)
      SELECT ${E}, ${I}
      FROM recent
      WHERE pair_count < ${LIMIT_PER_EMAIL_AND_IP}
        AND email_count < ${LIMIT_PER_EMAIL}
        AND ip_count < ${LIMIT_PER_IP}
      RETURNING id;
    `);

    const inserted = results[results.length - 1];

    if (inserted.rows.length === 1) {
      return { blocked: false, attemptId: inserted.rows[0].id };
    }

    return {
      blocked: true,
      retryAfterSeconds: await getRetryAfterSeconds(eKey, iKey),
    };
  } catch (error) {
    // Never log the email, IP or keys: only the error code/message.
    console.warn(
      `Login rate limiter unavailable, continuing without it (${error.code || error.message}).`
    );

    return { blocked: false, attemptId: null };
  }
};

/*
|--------------------------------------------------------------------------
| CLEAR ATTEMPTS
|--------------------------------------------------------------------------
| Called after a correct password or a password reset. Best effort.
|--------------------------------------------------------------------------
*/

export const clearLoginAttempts = async (email) => {
  try {
    await pool.query(
      "DELETE FROM login_attempts WHERE email_key = $1",
      [emailKey(email)]
    );

    // Housekeeping: rows older than a day are never needed.
    await pool.query(
      `
      DELETE FROM login_attempts
      WHERE attempted_at < CURRENT_TIMESTAMP - INTERVAL '1 day'
      `
    );
  } catch (error) {
    console.warn(
      `Could not clear login attempts (${error.code || error.message}).`
    );
  }
};

export const formatRetryMessage = (seconds) => {
  const minutes = Math.max(1, Math.ceil(seconds / 60));

  return `Too many login attempts. Try again in ${minutes} minute${
    minutes === 1 ? "" : "s"
  }.`;
};
