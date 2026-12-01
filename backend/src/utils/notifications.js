import pool from "../config/db.js";

/*
|--------------------------------------------------------------------------
| CREATE NOTIFICATION
|--------------------------------------------------------------------------
| Best-effort: a failure to store a notification is logged but never
| breaks the action that triggered it (status update, certificate, ...).
| Uses only the columns already read by notificationController.js.
|--------------------------------------------------------------------------
*/

export const createNotification = async (
  userId,
  title,
  message
) => {
  if (!userId) return;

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
  } catch (error) {
    console.error(
      "Create notification error:",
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
