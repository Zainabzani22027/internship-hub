// InternShipHub: READ-ONLY check "is this the database the deployed backend writes to?"
//
//   node backend/database/run_readonly_runtime_match.mjs
//
// Same connection and safety rules as run_readonly_audit.mjs (_readonly_session.mjs).
// It looks for traces that the PRODUCTION BACKEND left in its runtime database:
//   * student CV uploads: the backend stores a Cloudinary file reference in
//     student_profiles.cv_url. Two such files exist in Cloudinary:
//        cv/80e86e98-...  uploaded 2026-12-13 16:33 UTC
//        cv/8f75841f-...  uploaded 2026-12-16 03:58 UTC (production log: POST /api/students/profile/cv)
//   * the public category list returned by the live backend (8 categories).
// Only yes/no answers, timestamps and counts are printed: no names, e-mails or paths.
import { openReadOnlySession } from "./_readonly_session.mjs";

const { client, identity, close } = await openReadOnlySession();
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

try {
  console.log("== DATABASE IDENTITY");
  console.log(identity);

  console.log("== 1. WHICH SCHEMAS HOLD A 'certificates' TABLE, AND IS certificate_full_name IN EACH?");
  console.table(await q(`
    SELECT t.table_schema AS schema, t.table_type,
           EXISTS (SELECT 1 FROM information_schema.columns c
                   WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name
                     AND c.column_name = 'certificate_full_name') AS has_certificate_full_name
    FROM information_schema.tables t
    WHERE t.table_name = 'certificates'
    ORDER BY 1`));
  console.log("search_path for this session:", (await q("SHOW search_path"))[0].search_path);

  console.log("== 2. TRACES OF THE PRODUCTION BACKEND'S OWN CV UPLOADS");
  const trace = async (label, prefix) => {
    const r = await q(
      `SELECT COUNT(*)::int AS profiles, MAX(updated_at) AS last_profile_update
       FROM public.student_profiles WHERE position($1 in cv_url) > 0`, [prefix]);
    return { upload: label, found_in_this_database: r[0].profiles > 0, profile_last_updated: r[0].last_profile_update };
  };
  console.table([
    await trace("cv/8f75841f-  (12-16 03:58 UTC, production log)", "/cv/8f75841f-"),
    await trace("cv/80e86e98-  (12-13 16:33 UTC)", "/cv/80e86e98-"),
  ]);

  console.log("== 3. CATEGORIES (compare with the live backend: 8 categories, ids 1-8)");
  console.log((await q("SELECT COUNT(*)::int AS categories, MIN(id) AS min_id, MAX(id) AS max_id FROM public.categories"))[0]);

  console.log("== HOW TO READ THIS");
  console.log("Section 2 'found_in_this_database: true' for the 12-16 upload  => this IS the backend's database.");
  console.log("'false' for both uploads                                       => the backend writes to a DIFFERENT database/branch.");
} catch (error) {
  console.error(`\nCHECK FAILED: ${error.code || ""} ${String(error.message).split("\n")[0]}\n`);
  process.exitCode = 1;
} finally {
  await close();
}
