// InternShipHub: READ-ONLY database identification + migration audit (M1-M4).
//
//   node backend/database/run_readonly_audit.mjs
//
// Connection and safety rules: see _readonly_session.mjs (environment only,
// READ ONLY transaction with a proven write rejection, nothing secret printed).
// Output: database name, schema, server version, endpoint label, table row
// counts, an id-only checksum and the M1-M4 schema audit.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openReadOnlySession, stop } from "./_readonly_session.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { client, identity, close } = await openReadOnlySession();

try {
  console.log("== DATABASE IDENTITY");
  console.log(identity);

  const counts = {};
  for (const t of ["users", "student_profiles", "companies", "internships", "applications", "certificates", "notifications", "reports"]) {
    try {
      await client.query("SAVEPOINT c");
      counts[t] = (await client.query(`SELECT COUNT(*)::int AS n FROM public.${t}`)).rows[0].n;
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT c");
      counts[t] = "TABLE MISSING";
    }
  }
  // ids only: no e-mail, name or password data is read.
  const ids = (await client.query(
    `SELECT md5(COALESCE(string_agg(id::text, ',' ORDER BY id), '')) AS users_id_checksum, MAX(id) AS max_user_id FROM public.users`)).rows[0];
  console.log("== ROW COUNTS");
  console.log(counts);
  console.log(ids);

  const sql = fs.readFileSync(path.join(here, "audit_migrations_readonly.sql"), "utf8");
  const stripped = sql.replace(/--.*$/gm, "").replace(/'(?:[^']|'')*'/g, "''");
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|COPY|CALL)\b|\bCREATE\s+(TABLE|INDEX|FUNCTION|VIEW)\b/i.test(stripped))
    stop("the audit SQL contains a write statement. Stopped.");

  const rows = (await client.query(sql)).rows;

  console.log("== MIGRATION SUMMARY (M1-M4)");
  console.table(rows.filter((r) => r.kind === "SUMMARY").map((r) => ({ migration: r.migration, result: r.item, detail: r.expected })));

  const problems = rows.filter((r) => r.kind !== "SUMMARY" && r.status && r.status !== "OK");
  console.log("== ITEMS NOT OK (empty list = everything exists)");
  if (problems.length) console.table(problems.map((r) => ({ migration: r.migration, kind: r.kind, item: r.item, status: r.status, actual: r.actual })));
  else console.log("(none)");

  const cert = rows.find((r) => /certificates\.certificate_full_name/.test(r.item || ""));
  console.log("== BACKEND CONSISTENCY");
  console.log(
    cert && cert.status === "OK"
      ? "certificates.certificate_full_name EXISTS here, but the deployed backend reports it missing: this is probably NOT the database the deployed backend uses (different Neon branch/database)."
      : "certificates.certificate_full_name is missing here, which matches the deployed backend's error: this is consistent with being the same database."
  );
} catch (error) {
  console.error(`\nAUDIT FAILED: ${error.code || ""} ${String(error.message).split("\n")[0]}\n`);
  process.exitCode = 1;
} finally {
  await close();
}
