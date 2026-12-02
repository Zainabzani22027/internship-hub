import nodemailer from "nodemailer";

/*
|--------------------------------------------------------------------------
| TRANSACTIONAL EMAIL (GMAIL SMTP)
|--------------------------------------------------------------------------
| Sends email through Gmail SMTP using Nodemailer.
|
| Required environment variables (backend project):
|   GMAIL_USER          - Gmail address that sends the emails
|   GMAIL_APP_PASSWORD  - 16-character Google App Password for that account
|
| Email content, credentials and recipient addresses are never logged,
| because messages can contain secret links.
|--------------------------------------------------------------------------
*/

const SENDER_NAME = "InternShipHub";

const SEND_TIMEOUT_MS = 8000;

const SINGLE_ADDRESS_PATTERN =
  /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

let transporter = null;

const getGmailUser = () => {
  return (process.env.GMAIL_USER || "").trim();
};

// Google shows App Passwords in groups separated by spaces.
const getGmailAppPassword = () => {
  return (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
};

export const isEmailConfigured = () => {
  return Boolean(
    getGmailUser() &&
      getGmailAppPassword()
  );
};

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: getGmailUser(),
        pass: getGmailAppPassword(),
      },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
      logger: false,
      debug: false,
    });
  }

  return transporter;
};

/*
| Returns true when Gmail accepted the message, false otherwise.
| Never throws, so callers can always return their normal response.
*/
export const sendEmail = async ({ to, subject, html, text }) => {
  if (!isEmailConfigured()) {
    console.warn(
      "Email not sent: GMAIL_USER or GMAIL_APP_PASSWORD is not configured."
    );
    return false;
  }

  if (
    typeof to !== "string" ||
    !SINGLE_ADDRESS_PATTERN.test(to.trim())
  ) {
    console.warn(
      "Email not sent: recipient address is not a single valid address."
    );
    return false;
  }

  let timer;

  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error("Email sending timed out.");
        error.code = "ETIMEDOUT";
        reject(error);
      }, SEND_TIMEOUT_MS);
    });

    const info = await Promise.race([
      getTransporter().sendMail({
        from: {
          name: SENDER_NAME,
          address: getGmailUser(),
        },
        to: to.trim(),
        subject,
        html,
        text,
      }),
      timeout,
    ]);

    // Gmail must have accepted the recipient, otherwise nothing is delivered.
    if (!Array.isArray(info?.accepted) || info.accepted.length === 0) {
      console.error(
        "Email sending failed: recipient not accepted by the SMTP server."
      );
      return false;
    }

    return true;
  } catch (error) {
    // Only the error code is logged: messages can contain addresses.
    console.error(
      "Email sending failed:",
      error?.code || "UNKNOWN",
      error?.responseCode || ""
    );
    return false;
  } finally {
    clearTimeout(timer);
  }
};
