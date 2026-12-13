import pool from "../config/db.js";
import {
  createNotification,
  notifyAdmins,
} from "../utils/notifications.js";
import { isValidId } from "../middleware/validateIdParam.js";

/*
|--------------------------------------------------------------------------
| PLATFORM REPORTS
|--------------------------------------------------------------------------
| Students report an internship or a company. Admins review the reports.
|
| A report about an internship has reported_user_id = NULL.
| A report about a company has reported_user_id = the company's user and
| the internship the student was looking at in internship_id.
|--------------------------------------------------------------------------
*/

export const REPORT_REASONS = [
  "FAKE_LISTING",
  "SCAM_OR_PAYMENT_REQUEST",
  "INAPPROPRIATE_CONTENT",
  "MISLEADING_INFORMATION",
  "OTHER",
];

const REPORT_TARGETS = ["INTERNSHIP", "COMPANY"];
const REVIEW_STATUSES = ["REVIEWED", "RESOLVED", "DISMISSED"];
const FINAL_STATUSES = ["RESOLVED", "DISMISSED"];

const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 1000;
const ADMIN_NOTE_MAX = 1000;
const MAX_REPORTS_PER_DAY = 5;

const POSTGRES_UNDEFINED_COLUMN = "42703";

const reasonLabels = {
  FAKE_LISTING: "Fake listing",
  SCAM_OR_PAYMENT_REQUEST: "Scam or payment request",
  INAPPROPRIATE_CONTENT: "Inappropriate content",
  MISLEADING_INFORMATION: "Misleading information",
  OTHER: "Other",
};

/*
|--------------------------------------------------------------------------
| STUDENT: SUBMIT A REPORT
|--------------------------------------------------------------------------
| POST /api/reports
|--------------------------------------------------------------------------
*/

export const createReport = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const body = req.body || {};
    const targetType = String(body.targetType || "").toUpperCase();
    const reason = String(body.reason || "").toUpperCase();
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const internshipId = String(body.internshipId ?? "");

    if (!REPORT_TARGETS.includes(targetType)) {
      return res.status(400).json({
        success: false,
        message: "Report target must be INTERNSHIP or COMPANY.",
      });
    }

    if (!isValidId(internshipId)) {
      return res.status(400).json({
        success: false,
        message: "A valid internship is required.",
      });
    }

    if (!REPORT_REASONS.includes(reason)) {
      return res.status(400).json({
        success: false,
        message: "Please choose a valid report reason.",
      });
    }

    if (
      description.length < DESCRIPTION_MIN ||
      description.length > DESCRIPTION_MAX
    ) {
      return res.status(400).json({
        success: false,
        message: `Description must be between ${DESCRIPTION_MIN} and ${DESCRIPTION_MAX} characters.`,
      });
    }

    // The student may only report what they can see: a live, approved
    // internship, or one they have already applied to.
    const internshipResult = await client.query(
      `
      SELECT
        i.id,
        i.title,
        c.company_name,
        c.user_id AS company_user_id
      FROM internships i
      INNER JOIN companies c ON c.id = i.company_id
      WHERE i.id = $1
        AND (
          (i.approval_status = 'APPROVED' AND i.internship_status = 'LIVE')
          OR EXISTS (
            SELECT 1
            FROM applications a
            INNER JOIN student_profiles sp ON sp.id = a.student_id
            WHERE a.internship_id = i.id
              AND sp.user_id = $2
          )
        )
      LIMIT 1
      `,
      [internshipId, req.user.id]
    );

    if (!internshipResult.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Internship not found.",
      });
    }

    const internship = internshipResult.rows[0];
    const reportedUserId =
      targetType === "COMPANY" ? internship.company_user_id : null;

    await client.query("BEGIN");
    transactionStarted = true;

    // One report at a time per student, so the checks below cannot be
    // raced by parallel requests.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [`report-user:${req.user.id}`]
    );

    const dailyResult = await client.query(
      `
      SELECT COUNT(*)::int AS total
      FROM reports
      WHERE reporter_user_id = $1
        AND created_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'
      `,
      [req.user.id]
    );

    if (dailyResult.rows[0].total >= MAX_REPORTS_PER_DAY) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(429).json({
        success: false,
        message: `You can submit at most ${MAX_REPORTS_PER_DAY} reports per day. Please try again later.`,
      });
    }

    const duplicateResult = await client.query(
      `
      SELECT id
      FROM reports
      WHERE reporter_user_id = $1
        AND status = 'PENDING'
        AND (
          ($2::int IS NULL AND reported_user_id IS NULL AND internship_id = $3)
          OR ($2::int IS NOT NULL AND reported_user_id = $2)
        )
      LIMIT 1
      `,
      [req.user.id, reportedUserId, internship.id]
    );

    if (duplicateResult.rows.length) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        success: false,
        message:
          "You already have a pending report about this. An admin will review it soon.",
      });
    }

    const result = await client.query(
      `
      INSERT INTO reports (
        reporter_user_id,
        reported_user_id,
        internship_id,
        reason,
        description,
        status
      )
      VALUES ($1, $2, $3, $4, $5, 'PENDING')
      RETURNING id, reason, description, status, created_at
      `,
      [req.user.id, reportedUserId, internship.id, reason, description]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    await notifyAdmins(
      "New platform report",
      targetType === "COMPANY"
        ? `A student reported the company "${internship.company_name}" (${reasonLabels[reason]}).`
        : `A student reported the internship "${internship.title}" (${reasonLabels[reason]}).`,
      { link: "/admin/platform-reports", type: "REPORT_SUBMITTED" }
    );

    return res.status(201).json({
      success: true,
      message: "Thank you. Your report has been sent to the admin team.",
      report: result.rows[0],
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Create report error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to submit the report.",
    });
  } finally {
    client.release();
  }
};

/*
|--------------------------------------------------------------------------
| ADMIN: LIST REPORTS
|--------------------------------------------------------------------------
| GET /api/admin/reports?status=&search=
|
| Keeps the response shape { success, count, reports } used by the
| Reports & Analytics page. reviewed_by is read through to_jsonb so this
| also works before the review migration has been applied.
|--------------------------------------------------------------------------
*/

export const getAdminReports = async (req, res) => {
  try {
    const status = String(req.query.status || "").toUpperCase();
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    if (
      status &&
      !["PENDING", ...REVIEW_STATUSES].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid status filter.",
      });
    }

    if (search.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Search text is too long.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        r.id,
        r.reporter_user_id,
        r.reported_user_id,
        r.internship_id,
        r.reason,
        r.description,
        r.status,
        r.admin_note,
        r.created_at,
        r.resolved_at,
        to_jsonb(r)->>'updated_at' AS updated_at,
        CASE WHEN r.reported_user_id IS NULL THEN 'INTERNSHIP' ELSE 'COMPANY' END
          AS target_type,
        reporter.full_name AS reporter_name,
        reporter.email AS reporter_email,
        i.title AS internship_title,
        COALESCE(rc.company_name, ic.company_name) AS company_name,
        reviewer.full_name AS reviewed_by_name
      FROM reports r
      LEFT JOIN users reporter ON reporter.id = r.reporter_user_id
      LEFT JOIN internships i ON i.id = r.internship_id
      LEFT JOIN companies ic ON ic.id = i.company_id
      LEFT JOIN companies rc ON rc.user_id = r.reported_user_id
      LEFT JOIN users reviewer
        ON reviewer.id = NULLIF(to_jsonb(r)->>'reviewed_by', '')::int
      WHERE ($1 = '' OR r.status = $1)
        AND (
          $2 = ''
          OR reporter.full_name ILIKE '%' || $2 || '%'
          OR reporter.email ILIKE '%' || $2 || '%'
          OR i.title ILIKE '%' || $2 || '%'
          OR COALESCE(rc.company_name, ic.company_name) ILIKE '%' || $2 || '%'
          OR r.reason ILIKE '%' || $2 || '%'
          OR r.description ILIKE '%' || $2 || '%'
        )
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT 500
      `,
      [status, search.replace(/[\\%_]/g, (match) => `\\${match}`)]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      reports: result.rows,
    });
  } catch (error) {
    console.error("Get admin reports error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to get reports.",
    });
  }
};

/*
|--------------------------------------------------------------------------
| ADMIN: REVIEW A REPORT
|--------------------------------------------------------------------------
| PUT /api/admin/reports/:id   { status, adminNote }
|--------------------------------------------------------------------------
*/

export const reviewReport = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { id } = req.params;
    const body = req.body || {};
    const status = String(body.status || "").toUpperCase();
    const adminNote =
      typeof body.adminNote === "string" ? body.adminNote.trim() : "";

    if (!REVIEW_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be REVIEWED, RESOLVED or DISMISSED.",
      });
    }

    if (adminNote.length > ADMIN_NOTE_MAX) {
      return res.status(400).json({
        success: false,
        message: `Admin note must not be longer than ${ADMIN_NOTE_MAX} characters.`,
      });
    }

    await client.query("BEGIN");
    transactionStarted = true;

    const current = await client.query(
      `
      SELECT id, status, reporter_user_id, reason
      FROM reports
      WHERE id = $1
      LIMIT 1
      FOR UPDATE
      `,
      [id]
    );

    if (!current.rows.length) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        success: false,
        message: "Report not found.",
      });
    }

    const report = current.rows[0];

    if (FINAL_STATUSES.includes(report.status)) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        success: false,
        message: "This report has already been closed.",
      });
    }

    const isFinal = FINAL_STATUSES.includes(status);

    // reviewed_by / updated_at come from the review migration. If it has
    // not been applied yet, the review is still saved without them.
    const runUpdate = (withReviewColumns) =>
      client.query(
        `
        UPDATE reports
        SET
          status = $1,
          admin_note = $2,
          resolved_at = CASE WHEN $3 THEN CURRENT_TIMESTAMP ELSE resolved_at END
          ${withReviewColumns ? ", reviewed_by = $5, updated_at = CURRENT_TIMESTAMP" : ""}
        WHERE id = $4
        RETURNING id, status, admin_note, resolved_at
        `,
        withReviewColumns
          ? [status, adminNote || null, isFinal, id, req.user.id]
          : [status, adminNote || null, isFinal, id]
      );

    let updated;

    try {
      await client.query("SAVEPOINT review_update");
      updated = await runUpdate(true);
    } catch (error) {
      if (error.code !== POSTGRES_UNDEFINED_COLUMN) throw error;

      await client.query("ROLLBACK TO SAVEPOINT review_update");
      updated = await runUpdate(false);
    }

    await client.query("COMMIT");
    transactionStarted = false;

    if (report.reporter_user_id) {
      await createNotification(
        report.reporter_user_id,
        "Your report was reviewed",
        `Your report (${reasonLabels[report.reason] || "report"}) is now ${status.toLowerCase()}.${
          adminNote ? ` Admin note: ${adminNote}` : ""
        }`,
        { link: "/student/notifications", type: "REPORT_REVIEWED" }
      );
    }

    return res.status(200).json({
      success: true,
      message: "Report updated successfully.",
      report: updated.rows[0],
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Review report error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to update the report.",
    });
  } finally {
    client.release();
  }
};
