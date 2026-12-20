// InternShipHub: READ-ONLY proof of "which database is the LIVE backend connected to?"
//
//   node backend/database/run_readonly_backend_link_test.mjs
//
// How it works (no secrets are read, nothing is written):
//   1. Opens a READ ONLY session to the endpoint you give it (see _readonly_session.mjs).
//   2. Counts the sessions of OTHER clients on EVERY database of this endpoint
//      (pg_stat_activity, SELECT only).
//   3. Calls the live backend's public health URL a few times. That route only runs
//      "SELECT NOW()" on whatever database the backend's own DB_* settings point to.
//   4. Right after each call it counts again. The backend keeps its connection open for
//      about 10 seconds, so if it is connected to this endpoint, a new/active session
//      appears on the database it uses, and that database's NAME is reported.
//   5. If the backend is found on this endpoint, the migration audit and the data
//      traces are run (read-only) on exactly that database.
// The backend URL can be changed with BACKEND_HEALTH_URL (default: production).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { openReadOnlySession } from "./_readonly_session.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.BACKEND_HEALTH_URL || "https://internship-hub-backend-liard.vercel.app/api/health";
const { client, identity, close } = await openReadOnlySession();
const q = async (sql, p = []) => (await client.query(sql, p)).rows;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// pg_stat_activity is cached for the whole transaction; discard the cache before every look.
const sample = async (since) => {
  await q("SELECT pg_stat_clear_snapshot()");
  const rows = await q(
    `SELECT datname,
            COUNT(*)::int AS sessions,
            COUNT(*) FILTER (WHERE query ILIKE 'SELECT NOW()%')::int AS health_query_sessions,
            COUNT(*) FILTER (WHERE $1::timestamptz IS NOT NULL
                             AND (backend_start >= $1::timestamptz OR state_change >= $1::timestamptz))::int AS active_since_start
     FROM pg_stat_activity
     WHERE datname IS NOT NULL AND pid <> pg_backend_pid() AND backend_type = 'client backend'
     GROUP BY datname`, [since]);
  return Object.fromEntries(rows.map((r) => [r.datname, r]));
};

const followUp = (database) => {
  // Same credentials, only the database name changes. Credentials stay in the child's environment.
  const env = { ...process.env };
  if (env.DATABASE_URL) { const u = new URL(env.DATABASE_URL); u.pathname = "/" + encodeURIComponent(database); env.DATABASE_URL = u.toString(); }
  else env.DB_NAME = database;
  for (const script of ["run_readonly_audit.mjs", "run_readonly_runtime_match.mjs"]) {
    console.log(`\n######## ${script} on database "${database}" ########`);
    const r = spawnSync(process.execPath, [path.join(here, script)], { env, encoding: "utf8" });
    process.stdout.write(r.stdout || ""); process.stderr.write(r.stderr || "");
  }
};

let found = [];
let answered = false;
try {
  console.log("== ENDPOINT UNDER TEST");
  console.log({ audited_database: identity.database, endpoint: identity.endpoint, read_only_enforced: identity.read_only_enforced });
  // Can this role see what OTHER roles' sessions did? (Neon pooled endpoints reuse server
  // connections, so the connection COUNT alone may not change when the backend is called.)
  const canSee = (await q("SELECT pg_has_role(current_user, 'pg_read_all_stats', 'member') AS ok"))[0].ok;
  console.log("can see other sessions' activity:", canSee, "| pooled endpoint:", identity.pooled_connection);
  const databases = (await q("SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY 1")).map((r) => r.datname);
  console.log("databases on this endpoint:", databases.join(", "));
  console.log("live backend URL called:", URL_.replace(/^(https:\/\/[^/]+).*/, "$1"), "(path /api/health, SELECT NOW() only)");

  const baseline = {};
  const healthBase = {};
  for (let i = 0; i < 3; i++) {
    const s = await sample(null);
    for (const [d, v] of Object.entries(s)) { baseline[d] = Math.max(baseline[d] || 0, v.sessions); healthBase[d] = Math.max(healthBase[d] || 0, v.health_query_sessions); }
    await sleep(1500);
  }
  console.log("== BASELINE (max other sessions per database):", JSON.stringify(baseline));
  const t0 = (await q("SELECT clock_timestamp() AS t"))[0].t;

  const rows = [];
  const flagged = new Set();
  for (let i = 1; i <= 6; i++) {
    let http = "error";
    try { http = (await fetch(URL_, { signal: AbortSignal.timeout(25000) })).status; } catch (error) { http = error.name; }
    const s = await sample(t0);
    for (const [d, v] of Object.entries(s)) if (v.sessions > (baseline[d] || 0) || v.active_since_start > 0 || v.health_query_sessions > (healthBase[d] || 0)) flagged.add(d);
    rows.push({ ping: i, http, sessions_per_database: Object.entries(s).map(([d, v]) => `${d}=${v.sessions}`).join(" ") || "-", flagged_so_far: [...flagged].join(",") || "-" });
    await sleep(1500);
  }
  console.log("== PINGS");
  console.table(rows);
  answered = rows.some((r) => r.http === 200);
  found = [...flagged];

  console.log("== VERDICT");
  if (!answered) console.log("INCONCLUSIVE: the live backend did not answer with HTTP 200, so nothing can be concluded.");
  else if (found.length === 1) console.log(`POSITIVE: the live backend connected to THIS endpoint, database "${found[0]}".`);
  else if (found.length > 1) console.log(`POSITIVE (ambiguous): new connections appeared on several databases of this endpoint: ${found.join(", ")}. Close other database tools and run again.`);
  else if (!canSee) console.log(`NOT CONCLUSIVE: no change was seen, but this database role cannot see other sessions' activity (not a member of pg_read_all_stats) and the endpoint ${identity.pooled_connection ? "is pooled" : "may be pooled"}. Do not treat this as a NEGATIVE. Use run_readonly_runtime_match.mjs (data traces) instead.`);
  else console.log(`NEGATIVE: the live backend answered (HTTP 200) but left no trace on ANY database of this endpoint (${identity.endpoint}). Its DB_HOST points to a DIFFERENT Neon endpoint (another branch or project). (If another tool of yours was holding sessions open, close it and run again.)`);
} catch (error) {
  console.error(`\nCHECK FAILED: ${error.code || ""} ${String(error.message).split("\n")[0]}\n`);
  process.exitCode = 1;
} finally {
  await close();
}

if (answered && found.length === 1) followUp(found[0]);
