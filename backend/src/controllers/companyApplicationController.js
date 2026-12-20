import pool from "../config/db.js";
import { createNotification } from "../utils/notifications.js";

export const getCompanyApplications = async (req, res) => {
  try {
    const companyResult = await pool.query(
      "SELECT id FROM companies WHERE user_id = $1 LIMIT 1",
      [req.user.id]
    );

    if (!companyResult.rows.length) {
      return res.status(404).json({ success: false, message: "Company profile not found." });
    }

    const result = await pool.query(
      `
      SELECT
        a.id AS id,
        a.id AS application_id,
        a.internship_id,
        i.title AS internship_title,
        c.company_name,
        a.student_id AS student_profile_id,
        sp.user_id AS student_user_id,
        u.full_name AS student_name,
        u.email AS student_email,
        sp.phone,
        sp.country AS student_country,
        sp.city AS student_city,
        sp.university,
        sp.degree,
        sp.graduation_year,
        sp.about,
        sp.skills,
        sp.cv_url,
        sp.profile_image_url,
        a.status,
        a.cover_letter,
        a.applied_at,
        a.updated_at,
        a.internship_completed_at,
        a.certificate_full_name,
        cert.certificate_id,
        cert.certificate_url,
        cert.issue_date,
        cert.is_verified
      FROM applications a
      INNER JOIN internships i ON a.internship_id = i.id
      INNER JOIN companies c ON i.company_id = c.id
      INNER JOIN student_profiles sp ON a.student_id = sp.id
      INNER JOIN users u ON sp.user_id = u.id
      LEFT JOIN certificates cert ON cert.application_id = a.id
      WHERE c.id = $1
      ORDER BY a.applied_at DESC, a.id DESC
      `,
      [companyResult.rows[0].id]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      applications: result.rows,
    });
  } catch (error) {
    console.error("Get company applications error:", error);
    return res.status(500).json({ success: false, message: "Unable to get company applications." });
  }
};


export const markInternshipCompleted = async (req, res) => {
  try {
    const { applicationId } = req.params;

    if (!/^[1-9]\d*$/.test(String(applicationId))) {
      return res.status(400).json({ success: false, message: "Invalid application ID." });
    }

    // Only the first completion is recorded; repeating the action is harmless.
    const result = await pool.query(
      `
      UPDATE applications a
      SET internship_completed_at = CURRENT_TIMESTAMP,
          internship_completed_by = $1,
          updated_at = CURRENT_TIMESTAMP
      FROM internships i, companies c, student_profiles sp
      WHERE a.id = $2
        AND a.internship_id = i.id
        AND c.id = i.company_id
        AND sp.id = a.student_id
        AND c.user_id = $1
        AND a.status = 'SELECTED'
        AND a.internship_completed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM certificates cert WHERE cert.application_id = a.id)
      RETURNING a.id, a.internship_completed_at, a.certificate_full_name,
        sp.user_id AS student_user_id, i.title AS internship_title
      `,
      [req.user.id, applicationId]
    );

    if (result.rows.length) {
      const completed = result.rows[0];

      await createNotification(
        completed.student_user_id,
        "Internship completed",
        `Your internship "${completed.internship_title}" has been marked as completed. Confirm your full name on the Certificates page to receive your certificate.`,
        { link: "/student/certificates", type: "INTERNSHIP_COMPLETED" }
      );

      return res.status(200).json({
        success: true,
        message: "Student internship marked as completed.",
        application: {
          id: completed.id,
          internship_completed_at: completed.internship_completed_at,
          certificate_full_name: completed.certificate_full_name,
        },
      });
    }

    // A certificate that was issued before completion was tracked must not be
    // re-opened: the application is already finished (see updateApplicationStatus).
    const certifiedResult = await pool.query(
      `
      SELECT 1
      FROM applications a
      INNER JOIN internships i ON i.id = a.internship_id
      INNER JOIN companies c ON c.id = i.company_id
      INNER JOIN certificates cert ON cert.application_id = a.id
      WHERE a.id = $1 AND c.user_id = $2
      LIMIT 1
      `,
      [applicationId, req.user.id]
    );

    if (certifiedResult.rows.length) {
      return res.status(409).json({
        success: false,
        message: "A certificate has already been issued for this application.",
      });
    }

    const existingResult = await pool.query(
      `
      SELECT a.id, a.internship_completed_at, a.certificate_full_name
      FROM applications a
      INNER JOIN internships i ON i.id = a.internship_id
      INNER JOIN companies c ON c.id = i.company_id
      WHERE a.id = $1
        AND c.user_id = $2
        AND a.status = 'SELECTED'
        AND a.internship_completed_at IS NOT NULL
      LIMIT 1
      `,
      [applicationId, req.user.id]
    );

    if (!existingResult.rows.length) {
      return res.status(400).json({
        success: false,
        message: "Only a student selected for your internship can be marked completed.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Student internship was already marked as completed.",
      application: existingResult.rows[0],
    });
  } catch (error) {
    console.error("Mark internship completed error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to mark internship as completed.",
    });
  }
};
