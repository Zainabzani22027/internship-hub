import pool from "../config/db.js";

/*
|--------------------------------------------------------------------------
| ADMIN DASHBOARD STATS
|--------------------------------------------------------------------------
| GET /api/admin/dashboard
|--------------------------------------------------------------------------
*/

export const getDashboardStats = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'STUDENT') AS total_students,

        (SELECT COUNT(*) FROM users WHERE role = 'COMPANY') AS total_companies,

        (
          SELECT COUNT(DISTINCT company_id)
          FROM company_verifications
          WHERE status = 'PENDING'
        ) AS pending_companies,

        (SELECT COUNT(*) FROM internships) AS total_internships,

        (
          SELECT COUNT(*)
          FROM internships
          WHERE approval_status = 'PENDING'
        ) AS pending_internships,

        (
          SELECT COUNT(*)
          FROM internships
          WHERE approval_status = 'APPROVED'
            AND internship_status = 'LIVE'
        ) AS live_internships,

        (SELECT COUNT(*) FROM applications) AS total_applications,

        (SELECT COUNT(*) FROM certificates) AS total_certificates,

        (SELECT COUNT(*) FROM reports) AS total_reports,

        (
          SELECT COUNT(*)
          FROM companies
          WHERE verification_status = 'VERIFIED'
        ) AS verified_companies,

        (SELECT COUNT(*) FROM applications WHERE status = 'APPLIED') AS applied,
        (SELECT COUNT(*) FROM applications WHERE status = 'UNDER_REVIEW') AS under_review,
        (SELECT COUNT(*) FROM applications WHERE status = 'SHORTLISTED') AS shortlisted,
        (SELECT COUNT(*) FROM applications WHERE status = 'SELECTED') AS selected,
        (SELECT COUNT(*) FROM applications WHERE status = 'REJECTED') AS rejected
    `);

    // Internships per category, as a share of all internships.
    const categoryResult = await pool.query(`
      SELECT
        cat.name,
        COUNT(i.id)::int AS value
      FROM categories cat
      INNER JOIN internships i ON i.category_id = cat.id
      GROUP BY cat.id, cat.name
      ORDER BY value DESC, cat.name ASC
      LIMIT 8
    `);

    const stats = result.rows[0];
    const totalInternshipCount = Number(stats.total_internships);

    return res.status(200).json({
      success: true,
      stats: {
        totalStudents: Number(stats.total_students),
        totalCompanies: Number(stats.total_companies),
        pendingCompanies: Number(stats.pending_companies),
        totalInternships: Number(stats.total_internships),
        pendingInternships: Number(stats.pending_internships),
        liveInternships: Number(stats.live_internships),
        totalApplications: Number(stats.total_applications),
        totalCertificates: Number(stats.total_certificates),
        totalReports: Number(stats.total_reports),
        verifiedCompanies: Number(stats.verified_companies),
        // Items waiting for an admin decision.
        pendingReviews:
          Number(stats.pending_companies) +
          Number(stats.pending_internships),
        applied: Number(stats.applied),
        underReview: Number(stats.under_review),
        shortlisted: Number(stats.shortlisted),
        selected: Number(stats.selected),
        rejected: Number(stats.rejected),
        categoryStats: categoryResult.rows.map((row) => ({
          name: row.name,
          value: row.value,
          percentage:
            totalInternshipCount > 0
              ? Math.round((row.value / totalInternshipCount) * 100)
              : 0,
        })),
      },
    });
  } catch (error) {
    console.error(
      "Get admin dashboard stats error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to get admin dashboard statistics.",
    });
  }
};


/*
|--------------------------------------------------------------------------
| GET ALL STUDENTS
|--------------------------------------------------------------------------
| GET /api/admin/students
|--------------------------------------------------------------------------
*/

export const getAdminStudents = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        u.id,
        u.full_name,
        u.email,
        u.role,
        u.auth_provider,
        u.is_active,
        u.created_at,

        sp.phone,
        sp.country,
        sp.city,
        sp.university,
        sp.degree,
        sp.graduation_year,
        sp.about,
        sp.skills,
        sp.cv_url,
        sp.profile_image_url,
        sp.profile_completion

      FROM users u

      LEFT JOIN student_profiles sp
        ON u.id = sp.user_id

      WHERE u.role = 'STUDENT'

      ORDER BY u.created_at DESC, u.id DESC
    `);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      students: result.rows,
    });
  } catch (error) {
    console.error(
      "Get admin students error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to get students.",
    });
  }
};


/*
|--------------------------------------------------------------------------
| UPDATE STUDENT
|--------------------------------------------------------------------------
| PUT /api/admin/students/:id
|--------------------------------------------------------------------------
*/

export const updateAdminStudent = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      fullName,
      email,
      phone,
      country,
      city,
      university,
      degree,
      graduationYear,
      about,
      skills,
    } = req.body;

    if (!fullName || !email) {
      return res.status(400).json({
        success: false,
        message:
          "Full name and email are required.",
      });
    }

    const userResult = await pool.query(
      `
      SELECT
        id,
        role
      FROM users
      WHERE id = $1
      LIMIT 1
      `,
      [id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student not found.",
      });
    }

    if (userResult.rows[0].role !== "STUDENT") {
      return res.status(403).json({
        success: false,
        message:
          "This user is not a student.",
      });
    }

    const existingEmail = await pool.query(
      `
      SELECT id
      FROM users
      WHERE LOWER(email) = LOWER($1)
        AND id <> $2
      LIMIT 1
      `,
      [
        email.trim(),
        id,
      ]
    );

    if (existingEmail.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message:
          "This email is already being used by another account.",
      });
    }

    const normalizedSkills = Array.isArray(skills)
      ? skills
      : typeof skills === "string"
        ? skills
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean)
        : [];

    await pool.query(
      `
      UPDATE users
      SET
        full_name = $1,
        email = $2,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $3
      `,
      [
        fullName.trim(),
        // Stored lowercase, matching registration and login lookups.
        email.trim().toLowerCase(),
        id,
      ]
    );

    await pool.query(
      `
      INSERT INTO student_profiles (
        user_id,
        phone,
        country,
        city,
        university,
        degree,
        graduation_year,
        about,
        skills
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9
      )
      ON CONFLICT (user_id)
      DO UPDATE SET
        phone = EXCLUDED.phone,
        country = EXCLUDED.country,
        city = EXCLUDED.city,
        university = EXCLUDED.university,
        degree = EXCLUDED.degree,
        graduation_year = EXCLUDED.graduation_year,
        about = EXCLUDED.about,
        skills = EXCLUDED.skills
      `,
      [
        id,
        phone || null,
        country || null,
        city || null,
        university || null,
        degree || null,
        graduationYear || null,
        about || null,
        normalizedSkills,
      ]
    );

    const finalResult = await pool.query(
      `
      SELECT
        u.id,
        u.full_name,
        u.email,
        u.role,
        u.auth_provider,
        u.is_active,
        u.created_at,

        sp.phone,
        sp.country,
        sp.city,
        sp.university,
        sp.degree,
        sp.graduation_year,
        sp.about,
        sp.skills,
        sp.cv_url,
        sp.profile_image_url,
        sp.profile_completion

      FROM users u

      LEFT JOIN student_profiles sp
        ON u.id = sp.user_id

      WHERE u.id = $1
        AND u.role = 'STUDENT'

      LIMIT 1
      `,
      [id]
    );

    return res.status(200).json({
      success: true,
      message:
        "Student updated successfully.",
      student: finalResult.rows[0],
    });
  } catch (error) {
    console.error(
      "Update admin student error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to update student.",
    });
  }
};


/*
|--------------------------------------------------------------------------
| ACTIVATE / DEACTIVATE USER
|--------------------------------------------------------------------------
| PUT /api/admin/users/:id/status
|--------------------------------------------------------------------------
*/

export const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message:
          "isActive must be true or false.",
      });
    }

    const userResult = await pool.query(
      `
      SELECT
        id,
        full_name,
        email,
        role,
        is_active
      FROM users
      WHERE id = $1
      LIMIT 1
      `,
      [id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const user = userResult.rows[0];

    if (user.role === "ADMIN") {
      return res.status(403).json({
        success: false,
        message:
          "Admin account status cannot be changed.",
      });
    }

    const result = await pool.query(
      `
      UPDATE users
      SET
        is_active = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING
        id,
        full_name,
        email,
        role,
        is_active,
        updated_at
      `,
      [
        isActive,
        id,
      ]
    );

    return res.status(200).json({
      success: true,
      message: isActive
        ? "User activated successfully."
        : "User deactivated successfully.",
      user: result.rows[0],
    });
  } catch (error) {
    console.error(
      "Update user status error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to update user status.",
    });
  }
};


/*
|--------------------------------------------------------------------------
| ADMIN: APPLICATIONS (VIEW ONLY)
|--------------------------------------------------------------------------
| GET /api/admin/applications?search=&status=&page=&limit=
|
| Read-only overview of every application. It deliberately does NOT return
| CV links: CVs stay behind their existing authorised file endpoints.
|--------------------------------------------------------------------------
*/

const APPLICATION_STATUSES = [
  "APPLIED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "SELECTED",
  "REJECTED",
  "WITHDRAWN",
];

export const getAdminApplications = async (req, res) => {
  try {
    const status = String(req.query.status || "").toUpperCase();
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit, 10) || 20)
    );

    if (status && !APPLICATION_STATUSES.includes(status)) {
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

    const escapedSearch = search.replace(/[\\%_]/g, (match) => `\\${match}`);

    const result = await pool.query(
      `
      SELECT
        a.id,
        a.status,
        a.applied_at,
        a.internship_completed_at,
        u.full_name AS student_name,
        u.email AS student_email,
        sp.university,
        i.id AS internship_id,
        i.title AS internship_title,
        i.approval_status AS internship_approval_status,
        i.internship_status,
        c.company_name,
        c.verification_status AS company_verification_status,
        cert.certificate_id,
        CASE
          WHEN cert.id IS NULL THEN 'NOT_ISSUED'
          WHEN cert.is_verified THEN 'ISSUED'
          ELSE 'REVOKED'
        END AS certificate_status,
        COUNT(*) OVER()::int AS total_count
      FROM applications a
      INNER JOIN student_profiles sp ON sp.id = a.student_id
      INNER JOIN users u ON u.id = sp.user_id
      INNER JOIN internships i ON i.id = a.internship_id
      INNER JOIN companies c ON c.id = i.company_id
      LEFT JOIN certificates cert ON cert.application_id = a.id
      WHERE ($1 = '' OR a.status = $1)
        AND (
          $2 = ''
          OR u.full_name ILIKE '%' || $2 || '%'
          OR u.email ILIKE '%' || $2 || '%'
          OR sp.university ILIKE '%' || $2 || '%'
          OR i.title ILIKE '%' || $2 || '%'
          OR c.company_name ILIKE '%' || $2 || '%'
        )
      ORDER BY a.applied_at DESC, a.id DESC
      LIMIT $3 OFFSET $4
      `,
      [status, escapedSearch, limit, (page - 1) * limit]
    );

    const total = result.rows[0]?.total_count ?? 0;

    return res.status(200).json({
      success: true,
      count: total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      applications: result.rows.map(
        ({ total_count: _total, ...application }) => application
      ),
    });
  } catch (error) {
    console.error("Get admin applications error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to get applications.",
    });
  }
};
