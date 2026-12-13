import pool from "../config/db.js";

/*
|--------------------------------------------------------------------------
| NOTIFICATIONS
|--------------------------------------------------------------------------
| Best-effort: a failure to store a notification is logged but never
| breaks the action that triggered it (status update, certificate, ...).
|
| `link` is an optional in-app path (for example "/company/applications/5").
| Only paths starting with a single "/" are stored, so a notification can
| never send a user to another website.
|
| The `link` column is added by migration 20261212_notification_links_and_
| report_review.sql. Until it exists the notification is stored without a
| link, so the application keeps working before and after the migration.
|--------------------------------------------------------------------------
*/

const POSTGRES_UNDEFINED_COLUMN = "42703";

export const sanitizeNotificationLink = (link) => {
  if (typeof link !== "string") return null;

  const value = link.trim();

  if (
    value.length === 0 ||
    value.length > 255 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\s\u0000-\u001f]/.test(value)
  ) {
    return null;
  }

  return value;
};

export const createNotification = async (
  userId,
  title,
  message,
  { link = null, type = null } = {}
) => {
  if (!userId) return;

  const safeLink = sanitizeNotificationLink(link);

  try {
    await pool.query(
      `
      INSERT INTO notifications (
        user_id,
        title,
        message,
        notification_type,
        link,
        is_read,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, FALSE, CURRENT_TIMESTAMP)
      `,
      [userId, title, message, type, safeLink]
    );
  } catch (error) {
    if (error.code === POSTGRES_UNDEFINED_COLUMN) {
      // Migration not applied yet: store the notification without a link.
      try {
        await pool.query(
          `
          INSERT INTO notifications (
            user_id,
            title,
            message,
            is_read,
            created_at
          )
          VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
          `,
          [userId, title, message]
        );
        return;
      } catch (fallbackError) {
        console.error(
          "Create notification error:",
          fallbackError.message
        );
        return;
      }
    }

    console.error(
      "Create notification error:",
      error.message
    );
  }
};

/*
| Notify every active administrator.
*/
export const notifyAdmins = async (
  title,
  message,
  options = {}
) => {
  try {
    const admins = await pool.query(
      `
      SELECT id
      FROM users
      WHERE role = 'ADMIN'
        AND is_active = TRUE
      `
    );

    await Promise.all(
      admins.rows.map((admin) =>
        createNotification(
          admin.id,
          title,
          message,
          options
        )
      )
    );
  } catch (error) {
    console.error(
      "Notify admins error:",
      error.message
    );
  }
};

const applicationStatusLabels = {
  UNDER_REVIEW: "is now under review",
  SHORTLISTED: "has been shortlisted",
  INTERVIEW: "has moved to the interview stage",
  SELECTED: "has been selected",
  REJECTED: "was not selected",
};

export const describeApplicationStatus = (status) =>
  applicationStatusLabels[status] || `status changed to ${status}`;
