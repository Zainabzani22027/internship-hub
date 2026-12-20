/*
|--------------------------------------------------------------------------
| MIGRATIONS M1/M3/M4 + CERTIFICATES + NOTIFICATIONS + REPORTS + RATE LIMIT
|--------------------------------------------------------------------------
| Runs against a THROWAWAY database that this test creates and drops. It never
| touches any other database.
|
|   TEST_PG_URL=postgresql://user:password@localhost:5432/postgres  npm test
|
| TEST_PG_URL must point at a maintenance database of a LOCAL/test server whose
| user may CREATE DATABASE. Without it this file is skipped.
|
| It rebuilds the state of production at the time of the audit: M2 present,
| M1, M3 and M4 absent, with a certificate issued before M1 existed.
|--------------------------------------------------------------------------
*/
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(path.join(root, "package.json"));
const TEST_PG_URL = process.env.TEST_PG_URL;

if (!TEST_PG_URL) {
  test("migrations integration (skipped: set TEST_PG_URL to run)", { skip: true }, () => {});
} else {
  const pg = require("pg");
  const bcrypt = require("bcryptjs");

  const dbName = `ih_it_${crypto.randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(TEST_PG_URL);
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(adminUrl.hostname);
  const clientFor = (database) => {
    const u = new URL(TEST_PG_URL);
    u.pathname = `/${database}`;
    return new pg.Client({ connectionString: u.toString(), ssl: isLocal ? false : { rejectUnauthorized: false } });
  };
  const sqlFile = (...p) => fs.readFileSync(path.join(root, "database", ...p), "utf8");
  const M1 = sqlFile("migrations", "20261216_m1_guarded_repair.sql");
  const M3 = sqlFile("migrations", "20261212_login_attempts.sql");
  const M4 = sqlFile("migrations", "20261212_notification_links_and_report_review.sql");
  const AUDIT = sqlFile("audit_migrations_readonly.sql");

  const PASSWORD = "Audit#Pass123xyz";
  const EXCLUDED = {
    applications: ["internship_completed_at", "internship_completed_by", "certificate_full_name"],
    certificates: ["certificate_full_name"],
    notifications: ["link"],
    reports: ["reviewed_by", "updated_at"],
  };
  const TABLES = ["users", "student_profiles", "companies", "internships", "applications", "certificates",
    "notifications", "reports", "saved_internships", "categories", "company_verifications", "password_reset_tokens"];

  let admin; let db; let server; let base; let pool;
  const ids = {};
  const tokens = {};

  const api = async (method, url, { token, body } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(`${base}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = {};
    try { json = await res.json(); } catch { /* empty body */ }
    return { status: res.status, json };
  };
  const login = (email, password = PASSWORD) => api("POST", "/auth/login", { body: { email, password } });

  const snapshot = async () => {
    const out = {};
    for (const table of TABLES) {
      const minus = (EXCLUDED[table] || []).map((c) => `- '${c}'`).join(" ");
      const r = await db.query(
        `SELECT count(*)::int AS n, md5(coalesce(string_agg((to_jsonb(x) ${minus})::text, '|' ORDER BY (to_jsonb(x) ${minus})::text), '')) AS h FROM ${table} x`);
      out[table] = `${r.rows[0].n}:${r.rows[0].h}`;
    }
    return out;
  };
  const m2Fingerprint = async () => (await db.query(
    `SELECT md5(string_agg(x, '|' ORDER BY x)) AS h FROM (
       SELECT 'col '||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') AS x
         FROM information_schema.columns WHERE table_name='password_reset_tokens'
       UNION ALL SELECT 'idx '||indexdef FROM pg_indexes WHERE tablename='password_reset_tokens'
       UNION ALL SELECT 'con '||pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.password_reset_tokens'::regclass) s`
  )).rows[0].h;
  const auditSummary = async () => {
    const rows = (await db.query(AUDIT)).rows.filter((r) => r.kind === "SUMMARY");
    return Object.fromEntries(rows.map((r) => [r.migration, r.item]));
  };
  const hasColumn = async (table, column) => (await db.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2", [table, column])).rows.length > 0;
  const runMigration = async (sql) => {
    try { await db.query(sql); } catch (error) { await db.query("ROLLBACK").catch(() => {}); throw error; }
  };

  describe("production-like database: M1/M3/M4 missing, M2 present", () => {
    before(async () => {
      admin = clientFor("postgres");
      await admin.connect();
      await admin.query(`CREATE DATABASE ${dbName}`);
      db = clientFor(dbName);
      await db.connect();
      await db.query(sqlFile("schema.sql"));
      // schema.sql is a pg_dump file and empties search_path for the session.
      await db.query("SET search_path TO public");

      // Application under test, pointed at the throwaway database.
      Object.assign(process.env, {
        DB_HOST: adminUrl.hostname, DB_PORT: adminUrl.port || "5432", DB_NAME: dbName,
        DB_USER: decodeURIComponent(adminUrl.username), DB_PASSWORD: decodeURIComponent(adminUrl.password),
        DB_SSL: isLocal ? "false" : "true", JWT_SECRET: "integration_test_secret_not_real",
        FRONTEND_URL: "http://localhost:5173", VERCEL: "", NODE_ENV: "test",
        GMAIL_USER: "", GMAIL_APP_PASSWORD: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
        CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
      });
      const { default: app } = await import("../../src/app.js");
      pool = (await import("../../src/config/db.js")).default;
      server = app.listen(0);
      await new Promise((r) => server.once("listening", r));
      base = `http://127.0.0.1:${server.address().port}/api`;

      // ---- seed (full schema, then strip M1/M3/M4 to mimic production) ----
      const hash = await bcrypt.hash(PASSWORD, 4);
      const user = async (name, email, role) => (await db.query(
        "INSERT INTO users (full_name,email,password_hash,role) VALUES ($1,$2,$3,$4) RETURNING id", [name, email, hash, role])).rows[0].id;
      ids.admin = await user("Admin", "admin@it.test", "ADMIN");
      ids.alice = await user("Alice Student", "alice@it.test", "STUDENT");
      ids.bob = await user("Bob Student", "bob@it.test", "STUDENT");
      ids.carol = await user("Carol Student", "carol@it.test", "STUDENT");
      ids.acme = await user("Acme Owner", "acme@it.test", "COMPANY");
      ids.other = await user("Other Owner", "other@it.test", "COMPANY");
      for (const k of ["alice", "bob", "carol"]) {
        ids[`${k}Profile`] = (await db.query("INSERT INTO student_profiles (user_id) VALUES ($1) RETURNING id", [ids[k]])).rows[0].id;
      }
      ids.acmeCo = (await db.query("INSERT INTO companies (user_id,company_name,verification_status) VALUES ($1,'Acme Ltd','VERIFIED') RETURNING id", [ids.acme])).rows[0].id;
      await db.query("INSERT INTO companies (user_id,company_name,verification_status) VALUES ($1,'Other Ltd','VERIFIED')", [ids.other]);
      await db.query("INSERT INTO categories (name) VALUES ('Software Engineering')");
      ids.internship = (await db.query(
        `INSERT INTO internships (company_id,category_id,title,description,work_mode,deadline,approval_status,internship_status)
         VALUES ($1,1,'Backend Intern','APIs','REMOTE', CURRENT_DATE + 30,'APPROVED','LIVE') RETURNING id`, [ids.acmeCo])).rows[0].id;
      for (const k of ["alice", "bob"]) {
        ids[`${k}App`] = (await db.query(
          "INSERT INTO applications (internship_id,student_id,status) VALUES ($1,$2,'SELECTED') RETURNING id", [ids.internship, ids[`${k}Profile`]])).rows[0].id;
      }
      ids.legacyCert = "ISH-2026-LEGACY00001";
      await db.query(
        `INSERT INTO certificates (certificate_id,application_id,company_id,student_id,internship_id)
         VALUES ($1,$2,$3,$4,$5)`, [ids.legacyCert, ids.aliceApp, ids.acmeCo, ids.aliceProfile, ids.internship]);

      await db.query("DROP INDEX IF EXISTS idx_applications_completion");
      await db.query("ALTER TABLE certificates DROP COLUMN certificate_full_name");
      await db.query("ALTER TABLE applications DROP COLUMN internship_completed_at, DROP COLUMN internship_completed_by, DROP COLUMN certificate_full_name");
      await db.query("DROP TABLE login_attempts");
      await db.query("DROP INDEX IF EXISTS idx_reports_status_created, idx_reports_reporter, idx_notifications_user_time");
      await db.query("ALTER TABLE reports DROP COLUMN reviewed_by, DROP COLUMN updated_at");
      await db.query("ALTER TABLE notifications DROP COLUMN link");
    });

    after(async () => {
      if (server) await new Promise((r) => server.close(r));
      if (pool) await pool.end().catch(() => {});
      if (db) await db.end().catch(() => {});
      if (admin) {
        await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
        await admin.end().catch(() => {});
      }
    });

    test("audit sees exactly the production state", async () => {
      assert.deepEqual(await auditSummary(), { M1: "MISSING", M2: "COMPLETE", M3: "MISSING", M4: "MISSING" });
    });

    test("before M1 the certificate and applicant endpoints fail (documents the live bug)", async () => {
      tokens.alice = (await login("alice@it.test")).json.token;
      tokens.acme = (await login("acme@it.test")).json.token;
      assert.equal((await api("GET", `/certificates/verify/${ids.legacyCert}`)).status, 500);
      assert.equal((await api("GET", "/certificates/student", { token: tokens.alice })).status, 500);
      assert.equal((await api("GET", "/company/applications", { token: tokens.acme })).status, 500);
    });

    test("M3 and M4 are fail-open: login and notifications keep working before they exist", async () => {
      assert.equal((await login("carol@it.test")).status, 200);
      const { createNotification } = await import("../../src/utils/notifications.js");
      await createNotification(ids.carol, "Before M4", "no link column yet", { link: "/student/certificates" });
      assert.equal((await db.query("SELECT count(*)::int n FROM notifications WHERE title='Before M4'")).rows[0].n, 1);
      await db.query("DELETE FROM notifications WHERE title='Before M4'"); // test data only
    });

    test("failure modes leave the database unchanged", async () => {
      // M4 preflight: unexpected column type
      await db.query("ALTER TABLE notifications ALTER COLUMN title TYPE text");
      await assert.rejects(runMigration(M4), /preflight/i);
      await db.query("ALTER TABLE notifications ALTER COLUMN title TYPE character varying(255)");
      assert.equal(await hasColumn("notifications", "link"), false);
      // M1: wrong existing column type is refused and everything rolls back
      await db.query("ALTER TABLE certificates ADD COLUMN certificate_full_name text");
      await assert.rejects(runMigration(M1), /postflight/i);
      assert.equal(await hasColumn("applications", "internship_completed_at"), false);
      await db.query("ALTER TABLE certificates DROP COLUMN certificate_full_name");
      // M3: a different table with the same name is refused
      await db.query("CREATE TABLE login_attempts (id int)");
      await assert.rejects(runMigration(M3));
      assert.equal((await db.query("SELECT count(*)::int n FROM pg_indexes WHERE indexname LIKE 'idx_login_attempts%'")).rows[0].n, 0);
      await db.query("DROP TABLE login_attempts");
    });

    test("rollback statements from the migration headers work and keep rows", async () => {
      const before = await snapshot();
      await db.query("BEGIN");
      await db.query(M1); await db.query(M4); await db.query("BEGIN"); // M-files COMMIT; reopen a txn for rollbacks
      await db.query("DROP INDEX IF EXISTS idx_notifications_user_time, idx_reports_reporter, idx_reports_status_created");
      await db.query("ALTER TABLE reports DROP COLUMN IF EXISTS updated_at, DROP COLUMN IF EXISTS reviewed_by");
      await db.query("ALTER TABLE notifications DROP COLUMN IF EXISTS link");
      await db.query("ALTER TABLE certificates DROP COLUMN IF EXISTS certificate_full_name");
      await db.query("ALTER TABLE applications DROP COLUMN IF EXISTS certificate_full_name, DROP COLUMN IF EXISTS internship_completed_by, DROP COLUMN IF EXISTS internship_completed_at");
      await db.query("DROP INDEX IF EXISTS idx_applications_completion");
      await db.query("COMMIT");
      assert.deepEqual(await auditSummary(), { M1: "MISSING", M2: "COMPLETE", M3: "MISSING", M4: "MISSING" });
      assert.deepEqual(await snapshot(), before);
    });

    describe("after applying M1 repair, M4, M3 (in that order, each twice)", () => {
      let before; let m2;
      before_(async () => {
        before = await snapshot(); m2 = await m2Fingerprint();
        for (const sql of [M1, M4, M3]) { await runMigration(sql); await runMigration(sql); }
      });

      test("all four migrations audit COMPLETE", async () => {
        assert.deepEqual(await auditSummary(), { M1: "COMPLETE", M2: "COMPLETE", M3: "COMPLETE", M4: "COMPLETE" });
      });
      test("every existing row is unchanged and M2 is untouched", async () => {
        assert.deepEqual(await snapshot(), before);
        assert.equal(await m2Fingerprint(), m2);
      });

      test("the seven affected endpoints work", async () => {
        tokens.admin = (await login("admin@it.test")).json.token;
        tokens.acme = (await login("acme@it.test")).json.token;
        tokens.alice = (await login("alice@it.test")).json.token;
        for (const [m, u, t] of [
          ["GET", "/company/applications", tokens.acme], ["GET", "/admin/applications", tokens.admin],
          ["GET", "/admin/certificates", tokens.admin], ["GET", "/certificates/student", tokens.alice],
          ["GET", "/certificates/student/completed-applications", tokens.alice], ["GET", `/certificates/verify/${ids.legacyCert}`, null],
        ]) assert.equal((await api(m, u, { token: t })).status, 200, `${m} ${u}`);
        // already-certified application: status is locked on purpose (409, not 500)
        assert.equal((await api("PUT", `/applications/${ids.aliceApp}/status`, { token: tokens.acme, body: { status: "INTERVIEW" } })).status, 409);
      });

      test("legacy certificate: verifies and falls back to the account name; nothing is written", async () => {
        const certBefore = JSON.stringify((await db.query("SELECT * FROM certificates WHERE certificate_id=$1", [ids.legacyCert])).rows[0]);
        const v = await api("GET", `/certificates/verify/${ids.legacyCert}`);
        assert.equal(v.json.verified, true);
        assert.equal(v.json.certificate.student_name, "Alice Student");
        const list = await api("GET", "/certificates/student", { token: tokens.alice });
        assert.equal(list.json.certificates[0].certificate_full_name, "Alice Student"); // PNG name data
        const adminList = await api("GET", "/admin/certificates", { token: tokens.admin });
        assert.equal(adminList.json.certificates[0].student_name, "Alice Student");
        assert.equal(JSON.stringify((await db.query("SELECT * FROM certificates WHERE certificate_id=$1", [ids.legacyCert])).rows[0]), certBefore);
      });

      test("a stored confirmed name wins; blank names fall back; a revoked certificate is reported", async () => {
        await db.query("UPDATE certificates SET certificate_full_name='Locked Legal Name' WHERE certificate_id=$1", [ids.legacyCert]);
        assert.equal((await api("GET", `/certificates/verify/${ids.legacyCert}`)).json.certificate.student_name, "Locked Legal Name");
        await db.query("UPDATE certificates SET certificate_full_name='   ' WHERE certificate_id=$1", [ids.legacyCert]);
        assert.equal((await api("GET", `/certificates/verify/${ids.legacyCert}`)).json.certificate.student_name, "Alice Student");
        await db.query("UPDATE certificates SET certificate_full_name=NULL WHERE certificate_id=$1", [ids.legacyCert]);
        await db.query("UPDATE users SET full_name='' WHERE id=$1", [ids.alice]);
        const empty = await api("GET", `/certificates/verify/${ids.legacyCert}`);
        assert.equal(empty.status, 200); assert.ok(!empty.json.certificate.student_name);
        await db.query("UPDATE users SET full_name='Alice Student' WHERE id=$1", [ids.alice]);
        await db.query("UPDATE certificates SET is_verified=false WHERE certificate_id=$1", [ids.legacyCert]);
        const revoked = await api("GET", `/certificates/verify/${ids.legacyCert}`);
        assert.equal(revoked.status, 200); assert.equal(revoked.json.verified, false);
        await db.query("UPDATE certificates SET is_verified=true WHERE certificate_id=$1", [ids.legacyCert]);
      });

      test("invalid certificate ids never produce a server error", async () => {
        for (const id of ["ISH-0000-NOPE", "x".repeat(300), "' OR 1=1 --", "%27%3B%20DROP%20TABLE%20certificates%3B--", "ish-2026-legacy00001"]) {
          assert.equal((await api("GET", `/certificates/verify/${id}`)).status, 404, id);
        }
        assert.equal((await api("GET", "/certificates/verify/%E0%A4%A")).status, 400);
        assert.equal((await db.query("SELECT count(*)::int n FROM certificates")).rows[0].n, 1);
      });

      test("a certified legacy application cannot be re-opened as 'completed'", async () => {
        const r = await api("PUT", `/company/applications/${ids.aliceApp}/complete`, { token: tokens.acme });
        assert.equal(r.status, 409);
        assert.equal((await db.query("SELECT internship_completed_at FROM applications WHERE id=$1", [ids.aliceApp])).rows[0].internship_completed_at, null);
        assert.equal((await api("PUT", `/company/applications/${ids.aliceApp}/complete`, { token: (await login("other@it.test")).json.token })).status >= 400, true);
      });

      test("new certificate flow end to end keeps the locked name", async () => {
        tokens.bob = (await login("bob@it.test")).json.token;
        assert.ok((await api("POST", `/certificates/issue/${ids.bobApp}`, { token: tokens.acme })).status >= 400);
        assert.equal((await api("PUT", `/company/applications/${ids.bobApp}/complete`, { token: tokens.acme })).status, 200);
        assert.equal((await api("PUT", `/certificates/student/name/${ids.bobApp}`, { token: tokens.bob, body: { fullName: "Robert Q. Legal" } })).status, 200);
        assert.equal((await api("PUT", `/certificates/student/name/${ids.bobApp}`, { token: tokens.bob, body: { fullName: "Changed Later" } })).status, 409);
        const issued = await api("POST", `/certificates/issue/${ids.bobApp}`, { token: tokens.acme });
        assert.equal(issued.status, 201);
        assert.equal((await api("POST", `/certificates/issue/${ids.bobApp}`, { token: tokens.acme })).status, 409);
        const v = await api("GET", `/certificates/verify/${issued.json.certificate.certificate_id}`);
        assert.equal(v.json.certificate.student_name, "Robert Q. Legal");
        assert.equal((await api("GET", `/certificates/verify/${ids.legacyCert}`)).json.certificate.student_name, "Alice Student");
      });

      test("M4: notifications store and return their in-app link", async () => {
        const n = await api("GET", "/notifications", { token: tokens.bob });
        assert.ok(n.json.notifications.some((x) => x.link === "/student/certificates"));
        const { createNotification } = await import("../../src/utils/notifications.js");
        await createNotification(ids.carol, "Unsafe", "x", { link: "//evil.example" });
        assert.equal((await db.query("SELECT link FROM notifications WHERE title='Unsafe'")).rows[0].link, null);
      });

      test("M4: reports can be filed and reviewed, recording reviewer and time", async () => {
        const filed = await api("POST", "/reports", { token: tokens.alice, body: { targetType: "INTERNSHIP", internshipId: ids.internship, reason: "FAKE_LISTING", description: "integration test" } });
        assert.ok([200, 201].includes(filed.status));
        const list = await api("GET", "/admin/reports", { token: tokens.admin });
        assert.equal((await api("PUT", `/admin/reports/${list.json.reports[0].id}`, { token: tokens.admin, body: { status: "RESOLVED", adminNote: "checked" } })).status, 200);
        const row = (await db.query("SELECT reviewed_by, updated_at FROM reports LIMIT 1")).rows[0];
        assert.equal(row.reviewed_by, ids.admin); assert.ok(row.updated_at);
        assert.equal((await api("GET", "/admin/reports", { token: tokens.admin })).json.reports[0].reviewed_by_name, "Admin");
      });

      test("M3: repeated wrong passwords are throttled; others and the real owner afterwards are not harmed", async () => {
        const codes = [];
        for (let i = 0; i < 7; i++) codes.push((await login("carol@it.test", "Wrong#Pass999z")).status);
        assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401]);
        assert.ok(codes.includes(429), codes.join(","));
        assert.equal((await login("bob@it.test")).status, 200);
        const stored = (await db.query("SELECT email_key, ip_key FROM login_attempts")).rows;
        assert.ok(stored.length > 0);
        assert.ok(stored.every((r) => /^[0-9a-f]{64}$/.test(r.email_key) && (r.ip_key === null || /^[0-9a-f]{64}$/.test(r.ip_key))));
      });

      test("M2: password reset still works", async () => {
        const raw = crypto.randomBytes(32).toString("base64url");
        await db.query("INSERT INTO password_reset_tokens (user_id,token_hash,expires_at) VALUES ($1,$2,NOW()+interval '15 minutes')",
          [ids.bob, crypto.createHash("sha256").update(raw).digest("hex")]);
        const body = { token: raw, newPassword: "NewIt#Pass456xyz", confirmPassword: "NewIt#Pass456xyz" };
        assert.equal((await api("POST", "/auth/reset-password", { body })).status, 200);
        assert.equal((await api("POST", "/auth/reset-password", { body })).status, 400);
      });
    });
  });
}

// `before` is also a hook name for node:test; the nested block needs its own alias.
function before_(fn) { return before(fn); }
