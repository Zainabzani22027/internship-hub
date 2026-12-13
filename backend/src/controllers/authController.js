import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  createRemoteJWKSet,
  jwtVerify,
} from "jose";

import pool from "../config/db.js";

import {
  findUserByEmail,
  findUserById,
  findUserByProvider,
} from "../models/userModel.js";

import { generateToken } from "../utils/authToken.js";

import {
  clearLoginAttempts,
  formatRetryMessage,
  reserveLoginAttempt,
} from "../utils/loginRateLimit.js";

// Valid bcrypt hash (cost 12) of a random value, used only to keep login
// timing the same when the email does not exist.
const DUMMY_PASSWORD_HASH =
  "$2b$12$t.Qit/DXhMEu7Xpn20Sbv.VIH1X2T16xUVtoBPG7y618qe/C.HlHy";

import {
  isEmailConfigured,
  sendEmail,
} from "../utils/email.js";

import {
  BCRYPT_SALT_ROUNDS,
  validateNewPassword,
} from "../utils/passwordPolicy.js";

/*
|--------------------------------------------------------------------------
| CONSTANTS
|--------------------------------------------------------------------------
*/

const FRONTEND_URL =
  process.env.FRONTEND_URL ||
  "http://localhost:5173";

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID;

const GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET;

const GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  "http://localhost:5000/api/auth/google/callback";

const APPLE_CLIENT_ID =
  process.env.APPLE_CLIENT_ID;

const APPLE_TEAM_ID =
  process.env.APPLE_TEAM_ID;

const APPLE_KEY_ID =
  process.env.APPLE_KEY_ID;

const APPLE_PRIVATE_KEY =
  process.env.APPLE_PRIVATE_KEY;

const APPLE_REDIRECT_URI =
  process.env.APPLE_REDIRECT_URI ||
  "http://localhost:5000/api/auth/apple/callback";

/*
| In production the localhost fallbacks above can never work, so a
| provider counts as configured only when its redirect URI is set too.
*/
const IS_DEPLOYED =
  Boolean(process.env.VERCEL) ||
  process.env.NODE_ENV === "production";

const isGoogleConfigured = () =>
  Boolean(
    GOOGLE_CLIENT_ID &&
      GOOGLE_CLIENT_SECRET &&
      (!IS_DEPLOYED || process.env.GOOGLE_REDIRECT_URI)
  );

const isAppleConfigured = () =>
  Boolean(
    APPLE_CLIENT_ID &&
      APPLE_TEAM_ID &&
      APPLE_KEY_ID &&
      APPLE_PRIVATE_KEY &&
      (!IS_DEPLOYED || process.env.APPLE_REDIRECT_URI)
  );

/*
|--------------------------------------------------------------------------
| JWT
|--------------------------------------------------------------------------
| generateToken (utils/authToken.js) embeds a password fingerprint so
| tokens issued before a password change are rejected by `protect`.
|--------------------------------------------------------------------------
*/

/*
|--------------------------------------------------------------------------
| OAUTH STATE
|--------------------------------------------------------------------------
*/

const generateOAuthState = ({
  provider,
  mode,
  role,
  companyName,
}) => {
  return jwt.sign(
    {
      provider,
      mode,
      role,
      companyName:
        companyName || "",
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "10m",
    }
  );
};

const verifyOAuthState = (state) => {
  return jwt.verify(
    state,
    process.env.JWT_SECRET
  );
};

/*
|--------------------------------------------------------------------------
| REDIRECT HELPER
|--------------------------------------------------------------------------
*/

const redirectWithError = (
  res,
  message
) => {
  const encodedMessage =
    encodeURIComponent(message);

  return res.redirect(
    `${FRONTEND_URL}/auth/callback?error=${encodedMessage}`
  );
};

/*
|--------------------------------------------------------------------------
| SAFE SOCIAL AUTH ERRORS
|--------------------------------------------------------------------------
| Only messages from this error type are shown to the user. Any other
| error (database, network, provider) is replaced by a generic message.
|--------------------------------------------------------------------------
*/

class SocialAuthError extends Error {}

const getSocialAuthErrorMessage = (
  error,
  fallback
) => {
  return error instanceof SocialAuthError
    ? error.message
    : fallback;
};

/*
|--------------------------------------------------------------------------
| ROLE NORMALIZATION
|--------------------------------------------------------------------------
*/

const normalizeRole = (role) => {
  const normalized =
    String(role || "STUDENT")
      .toUpperCase();

  if (
    !["STUDENT", "COMPANY"].includes(
      normalized
    )
  ) {
    return "STUDENT";
  }

  return normalized;
};

/*
|--------------------------------------------------------------------------
| CREATE SOCIAL USER
|--------------------------------------------------------------------------
*/

const createSocialUser = async ({
  fullName,
  email,
  provider,
  providerUid,
  role,
  companyName,
}) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
      INSERT INTO users (
        full_name,
        email,
        password_hash,
        role,
        auth_provider,
        provider_uid
      )
      VALUES (
        $1,
        $2,
        NULL,
        $3,
        $4,
        $5
      )
      RETURNING
        id,
        full_name,
        email,
        role,
        auth_provider,
        provider_uid,
        is_active,
        created_at
      `,
      [
        fullName.trim(),
        email.trim().toLowerCase(),
        role,
        provider,
        providerUid,
      ]
    );

    const user =
      result.rows[0];

    if (role === "STUDENT") {
      await client.query(
        `
        INSERT INTO student_profiles (
          user_id,
          profile_completion
        )
        VALUES ($1, 10)
        `,
        [user.id]
      );
    }

    if (role === "COMPANY") {
      const finalCompanyName =
        companyName?.trim() ||
        fullName.trim();

      await client.query(
        `
        INSERT INTO companies (
          user_id,
          company_name,
          verification_status
        )
        VALUES ($1, $2, 'PENDING')
        `,
        [
          user.id,
          finalCompanyName,
        ]
      );
    }

    await client.query("COMMIT");

    return user;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

/*
|--------------------------------------------------------------------------
| COMPLETE SOCIAL LOGIN
|--------------------------------------------------------------------------
*/

const completeSocialAuthentication = async ({
  provider,
  providerUid,
  email,
  fullName,
  mode,
  role,
  companyName,
  emailVerified,
}) => {
  let user =
    await findUserByProvider(
      provider,
      providerUid
    );

  /*
  |--------------------------------------------------------------------------
  | Existing provider account
  |--------------------------------------------------------------------------
  */

  if (user) {
    if (!user.is_active) {
      throw new SocialAuthError(
        "Your account is currently inactive."
      );
    }

    return user;
  }

  /*
  |--------------------------------------------------------------------------
  | Email ownership must be verified by the provider before the
  | email can be linked to an existing account or used for a new one.
  |--------------------------------------------------------------------------
  */

  if (!emailVerified) {
    throw new SocialAuthError(
      "Your social account email is not verified. Please verify it with the provider or use email and password."
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Existing email account
  |--------------------------------------------------------------------------
  */

  user =
    await findUserByEmail(email);

  if (user) {
    if (!user.is_active) {
      throw new SocialAuthError(
        "Your account is currently inactive."
      );
    }

    // Admin accounts are never linked automatically to a social login.
    if (user.role === "ADMIN") {
      throw new SocialAuthError(
        "Administrator accounts must sign in with email and password."
      );
    }

    /*
    |--------------------------------------------------------------------------
    | Link verified social account with existing email
    |--------------------------------------------------------------------------
    */

    const result =
      await pool.query(
        `
        UPDATE users
        SET
          provider_uid = $1,
          auth_provider = $2,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $3
        RETURNING
          id,
          full_name,
          email,
          role,
          auth_provider,
          provider_uid,
          is_active,
          created_at,
          updated_at,
          password_hash
        `,
        [
          providerUid,
          provider,
          user.id,
        ]
      );

    return result.rows[0];
  }

  /*
  |--------------------------------------------------------------------------
  | Login mode should NOT silently create account
  |--------------------------------------------------------------------------
  */

  if (mode === "login") {
    throw new SocialAuthError(
      "No account was found for this social account. Please use Sign Up first."
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Create new social account
  |--------------------------------------------------------------------------
  */

  const normalizedRole =
    normalizeRole(role);

  return createSocialUser({
    fullName:
      fullName || "InternShipHub User",
    email,
    provider,
    providerUid,
    role: normalizedRole,
    companyName,
  });
};

/*
|--------------------------------------------------------------------------
| EMAIL REGISTER
|--------------------------------------------------------------------------
*/

export const register = async (
  req,
  res
) => {
  const client =
    await pool.connect();

  try {
    const {
      fullName,
      email,
      password,
      role,
      companyName,
    } = req.body;

    if (
      !fullName ||
      !email ||
      !password ||
      !role
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Full name, email, password and role are required.",
      });
    }

    const normalizedRole =
      role.toUpperCase();

    if (
      !["STUDENT", "COMPANY"].includes(
        normalizedRole
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Role must be STUDENT or COMPANY.",
      });
    }

    if (
      typeof email !== "string" ||
      email.trim().length > 254 ||
      !EMAIL_PATTERN.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please enter a valid email address.",
      });
    }

    // Same password rules as change/reset password.
    const passwordError =
      validateNewPassword(password);

    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError.replace(
          /^New password/,
          "Password"
        ),
      });
    }

    if (
      normalizedRole === "COMPANY" &&
      !companyName
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Company name is required.",
      });
    }

    const existingUser =
      await findUserByEmail(email.trim());

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists.",
      });
    }

    const passwordHash =
      await bcrypt.hash(
        password,
        BCRYPT_SALT_ROUNDS
      );

    await client.query("BEGIN");

    const userResult =
      await client.query(
        `
        INSERT INTO users (
          full_name,
          email,
          password_hash,
          role,
          auth_provider
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          'EMAIL'
        )
        RETURNING
          id,
          full_name,
          email,
          role,
          auth_provider,
          is_active,
          created_at
        `,
        [
          fullName.trim(),
          email.trim().toLowerCase(),
          passwordHash,
          normalizedRole,
        ]
      );

    const user =
      userResult.rows[0];

    if (
      normalizedRole === "STUDENT"
    ) {
      await client.query(
        `
        INSERT INTO student_profiles (
          user_id,
          profile_completion
        )
        VALUES ($1, 10)
        `,
        [user.id]
      );
    }

    if (
      normalizedRole === "COMPANY"
    ) {
      await client.query(
        `
        INSERT INTO companies (
          user_id,
          company_name,
          verification_status
        )
        VALUES (
          $1,
          $2,
          'PENDING'
        )
        `,
        [
          user.id,
          companyName.trim(),
        ]
      );
    }

    await client.query("COMMIT");

    const token =
      generateToken({
        ...user,
        password_hash: passwordHash,
      });

    return res.status(201).json({
      success: true,
      message:
        "Account created successfully.",
      token,
      user,
    });
  } catch (error) {
    await client.query("ROLLBACK");

    console.error(
      "Register error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to create account.",
    });
  } finally {
    client.release();
  }
};

/*
|--------------------------------------------------------------------------
| EMAIL LOGIN
|--------------------------------------------------------------------------
*/

export const login = async (
  req,
  res
) => {
  try {
    const {
      email,
      password,
    } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Email and password are required.",
      });
    }

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      email.trim().length > 254 ||
      password.length > 1024
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid email or password.",
      });
    }

    /*
    | Rate limit BEFORE the password is checked. The attempt is recorded
    | first, so parallel requests cannot bypass the limit, and a locked
    | account gives the same answer for correct and wrong passwords.
    */
    const attempt =
      await reserveLoginAttempt(
        email,
        req
      );

    if (attempt.blocked) {
      res.set(
        "Retry-After",
        String(attempt.retryAfterSeconds)
      );

      return res.status(429).json({
        success: false,
        message: formatRetryMessage(
          attempt.retryAfterSeconds
        ),
      });
    }

    const user =
      await findUserByEmail(
        email.trim()
      );

    if (
      !user ||
      !user.password_hash
    ) {
      // Same work as a real check, so response time does not reveal
      // whether an account exists.
      await bcrypt.compare(
        password,
        DUMMY_PASSWORD_HASH
      );

      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password.",
      });
    }

    const passwordMatches =
      await bcrypt.compare(
        password,
        user.password_hash
      );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password.",
      });
    }

    // Correct password: forget earlier failures for this email.
    await clearLoginAttempts(email);

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message:
          "Your account is currently inactive.",
      });
    }

    const token =
      generateToken(user);

    return res.status(200).json({
      success: true,
      message:
        "Login successful.",
      token,
      user: {
        id: user.id,
        fullName:
          user.full_name,
        email: user.email,
        role: user.role,
        authProvider:
          user.auth_provider,
      },
    });
  } catch (error) {
    console.error(
      "Login error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to login.",
    });
  }
};

/*
|--------------------------------------------------------------------------
| GOOGLE LOGIN / SIGNUP
|--------------------------------------------------------------------------
*/

export const googleAuth = async (
  req,
  res
) => {
  try {
    if (!isGoogleConfigured()) {
      // Log only the missing variable NAMES (never values) so the
      // deployment logs show exactly what has to be configured.
      const missing = [
        !GOOGLE_CLIENT_ID && "GOOGLE_CLIENT_ID",
        !GOOGLE_CLIENT_SECRET && "GOOGLE_CLIENT_SECRET",
        IS_DEPLOYED &&
          !process.env.GOOGLE_REDIRECT_URI &&
          "GOOGLE_REDIRECT_URI",
      ].filter(Boolean);

      console.warn(
        `Google OAuth is not configured. Missing environment variables: ${missing.join(", ")}`
      );

      return redirectWithError(
        res,
        "Google authentication is not configured yet."
      );
    }

    const mode =
      req.query.mode === "signup"
        ? "signup"
        : "login";

    const role =
      normalizeRole(
        req.query.role
      );

    const companyName =
      String(
        req.query.companyName || ""
      );

    const state =
      generateOAuthState({
        provider: "GOOGLE",
        mode,
        role,
        companyName,
      });

    const params =
      new URLSearchParams({
        client_id:
          GOOGLE_CLIENT_ID,
        redirect_uri:
          GOOGLE_REDIRECT_URI,
        response_type: "code",
        scope:
          "openid email profile",
        state,
        access_type: "online",
        prompt: "select_account",
      });

    return res.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
    );
  } catch (error) {
    console.error(
      "Google auth start error:",
      error
    );

    return redirectWithError(
      res,
      "Unable to start Google authentication."
    );
  }
};

/*
|--------------------------------------------------------------------------
| GOOGLE CALLBACK
|--------------------------------------------------------------------------
*/

export const googleCallback =
  async (req, res) => {
    try {
      const {
        code,
        state,
        error,
      } = req.query;

      if (error) {
        return redirectWithError(
          res,
          "Google authentication was cancelled."
        );
      }

      if (!code || !state) {
        return redirectWithError(
          res,
          "Invalid Google authentication response."
        );
      }

      const stateData =
        verifyOAuthState(state);

      if (
        stateData.provider !==
        "GOOGLE"
      ) {
        return redirectWithError(
          res,
          "Invalid authentication state."
        );
      }

      const tokenResponse =
        await fetch(
          "https://oauth2.googleapis.com/token",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/x-www-form-urlencoded",
            },
            body:
              new URLSearchParams({
                code,
                client_id:
                  GOOGLE_CLIENT_ID,
                client_secret:
                  GOOGLE_CLIENT_SECRET,
                redirect_uri:
                  GOOGLE_REDIRECT_URI,
                grant_type:
                  "authorization_code",
              }),
          }
        );

      const tokenData =
        await tokenResponse.json();

      if (
        !tokenResponse.ok ||
        !tokenData.access_token
      ) {
        console.error(
          "Google token error:",
          tokenData
        );

        return redirectWithError(
          res,
          "Unable to complete Google authentication."
        );
      }

      const userInfoResponse =
        await fetch(
          "https://openidconnect.googleapis.com/v1/userinfo",
          {
            headers: {
              Authorization:
                `Bearer ${tokenData.access_token}`,
            },
          }
        );

      const googleUser =
        await userInfoResponse.json();

      if (
        !userInfoResponse.ok ||
        !googleUser.email ||
        !googleUser.sub
      ) {
        return redirectWithError(
          res,
          "Unable to read Google account information."
        );
      }

      const user =
        await completeSocialAuthentication(
          {
            provider: "GOOGLE",
            providerUid:
              googleUser.sub,
            email:
              googleUser.email,
            fullName:
              googleUser.name ||
              googleUser.email.split("@")[0],
            mode:
              stateData.mode,
            role:
              stateData.role,
            companyName:
              stateData.companyName,
            emailVerified:
              googleUser.email_verified === true,
          }
        );

      const appToken =
        generateToken(user);

      return res.redirect(
        `${FRONTEND_URL}/auth/callback?token=${encodeURIComponent(appToken)}`
      );
    } catch (error) {
      console.error(
        "Google callback error:",
        error.message
      );

      return redirectWithError(
        res,
        getSocialAuthErrorMessage(
          error,
          "Google authentication failed."
        )
      );
    }
  };

/*
|--------------------------------------------------------------------------
| APPLE CLIENT SECRET
|--------------------------------------------------------------------------
*/

const createAppleClientSecret =
  () => {
    if (
      !APPLE_TEAM_ID ||
      !APPLE_KEY_ID ||
      !APPLE_CLIENT_ID ||
      !APPLE_PRIVATE_KEY
    ) {
      throw new Error(
        "Apple authentication environment variables are missing."
      );
    }

    const privateKey =
      APPLE_PRIVATE_KEY.replace(
        /\\n/g,
        "\n"
      );

    const now =
      Math.floor(
        Date.now() / 1000
      );

    return jwt.sign(
      {
        iss: APPLE_TEAM_ID,
        iat: now,
        exp:
          now + 60 * 60 * 24 * 150,
        aud:
          "https://appleid.apple.com",
        sub:
          APPLE_CLIENT_ID,
      },
      privateKey,
      {
        algorithm: "ES256",
        keyid: APPLE_KEY_ID,
      }
    );
  };

/*
|--------------------------------------------------------------------------
| APPLE AUTH START
|--------------------------------------------------------------------------
*/

export const appleAuth = async (
  req,
  res
) => {
  try {
    if (!isAppleConfigured()) {
      return redirectWithError(
        res,
        "Apple authentication is not configured yet."
      );
    }

    const mode =
      req.query.mode === "signup"
        ? "signup"
        : "login";

    const role =
      normalizeRole(
        req.query.role
      );

    const companyName =
      String(
        req.query.companyName || ""
      );

    const state =
      generateOAuthState({
        provider: "APPLE",
        mode,
        role,
        companyName,
      });

    const params =
      new URLSearchParams({
        client_id:
          APPLE_CLIENT_ID,
        redirect_uri:
          APPLE_REDIRECT_URI,
        response_type: "code",
        response_mode: "form_post",
        scope: "name email",
        state,
      });

    return res.redirect(
      `https://appleid.apple.com/auth/authorize?${params.toString()}`
    );
  } catch (error) {
    console.error(
      "Apple auth start error:",
      error
    );

    return redirectWithError(
      res,
      "Unable to start Apple authentication."
    );
  }
};

/*
|--------------------------------------------------------------------------
| APPLE PUBLIC KEYS
|--------------------------------------------------------------------------
*/

const appleJWKS =
  createRemoteJWKSet(
    new URL(
      "https://appleid.apple.com/auth/keys"
    )
  );

/*
|--------------------------------------------------------------------------
| APPLE CALLBACK
|--------------------------------------------------------------------------
*/

export const appleCallback =
  async (req, res) => {
    try {
      const {
        code,
        state,
        error,
        user: appleUserData,
      } = req.body;

      if (error) {
        return redirectWithError(
          res,
          "Apple authentication was cancelled."
        );
      }

      if (!code || !state) {
        return redirectWithError(
          res,
          "Invalid Apple authentication response."
        );
      }

      const stateData =
        verifyOAuthState(state);

      if (
        stateData.provider !==
        "APPLE"
      ) {
        return redirectWithError(
          res,
          "Invalid authentication state."
        );
      }

      const clientSecret =
        createAppleClientSecret();

      const tokenResponse =
        await fetch(
          "https://appleid.apple.com/auth/token",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/x-www-form-urlencoded",
            },
            body:
              new URLSearchParams({
                client_id:
                  APPLE_CLIENT_ID,
                client_secret:
                  clientSecret,
                code,
                grant_type:
                  "authorization_code",
                redirect_uri:
                  APPLE_REDIRECT_URI,
              }),
          }
        );

      const tokenData =
        await tokenResponse.json();

      if (
        !tokenResponse.ok ||
        !tokenData.id_token
      ) {
        console.error(
          "Apple token error:",
          tokenData
        );

        return redirectWithError(
          res,
          "Unable to complete Apple authentication."
        );
      }

      const verified =
        await jwtVerify(
          tokenData.id_token,
          appleJWKS,
          {
            issuer:
              "https://appleid.apple.com",
            audience:
              APPLE_CLIENT_ID,
          }
        );

      const claims =
        verified.payload;

      const providerUid =
        String(claims.sub || "");

      const email =
        claims.email ||
        "";

      if (!providerUid || !email) {
        return redirectWithError(
          res,
          "Apple did not provide the required account information."
        );
      }

      let firstName = "";
      let lastName = "";

      if (appleUserData) {
        try {
          const parsed =
            typeof appleUserData ===
            "string"
              ? JSON.parse(
                  appleUserData
                )
              : appleUserData;

          firstName =
            parsed?.name?.firstName ||
            "";

          lastName =
            parsed?.name?.lastName ||
            "";
        } catch {
          // Ignore invalid optional Apple name data.
        }
      }

      const fullName =
        `${firstName} ${lastName}`
          .trim() ||
        email.split("@")[0];

      const user =
        await completeSocialAuthentication(
          {
            provider: "APPLE",
            providerUid,
            email,
            fullName,
            mode:
              stateData.mode,
            role:
              stateData.role,
            companyName:
              stateData.companyName,
            // Apple sends email_verified as a boolean or as the string "true".
            emailVerified:
              claims.email_verified === true ||
              claims.email_verified === "true",
          }
        );

      const appToken =
        generateToken(user);

      return res.redirect(
        `${FRONTEND_URL}/auth/callback?token=${encodeURIComponent(appToken)}`
      );
    } catch (error) {
      console.error(
        "Apple callback error:",
        error.message
      );

      return redirectWithError(
        res,
        getSocialAuthErrorMessage(
          error,
          "Apple authentication failed."
        )
      );
    }
  };

/*
|--------------------------------------------------------------------------
| GET CURRENT USER
|--------------------------------------------------------------------------
*/

export const getMe = async (
  req,
  res
) => {
  try {
    const user =
      await findUserById(
        req.user.id
      );

    if (!user) {
      return res.status(404).json({
        success: false,
        message:
          "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.error(
      "Get user error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to get user information.",
    });
  }
};

/*
|--------------------------------------------------------------------------
| CHANGE PASSWORD
|--------------------------------------------------------------------------
| PUT /api/auth/change-password
| Authenticated users can change only their own password.
| A new token is returned; every previously issued token becomes invalid.
|--------------------------------------------------------------------------
*/

export const changePassword = async (
  req,
  res
) => {
  try {
    const {
      currentPassword,
      newPassword,
      confirmPassword,
    } = req.body || {};

    if (
      typeof currentPassword !== "string" ||
      currentPassword.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Current password is required.",
      });
    }

    const policyError =
      validateNewPassword(newPassword);

    if (policyError) {
      return res.status(400).json({
        success: false,
        message: policyError,
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message:
          "New password and confirm password do not match.",
      });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({
        success: false,
        message:
          "New password must be different from the current password.",
      });
    }

    const userResult =
      await pool.query(
        `
        SELECT id, role, is_active, password_hash
        FROM users
        WHERE id = $1
        LIMIT 1
        `,
        [req.user.id]
      );

    const user =
      userResult.rows[0];

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (!user.password_hash) {
      return res.status(400).json({
        success: false,
        message:
          "This account signs in with Google or Apple and has no password to change.",
      });
    }

    const currentMatches =
      await bcrypt.compare(
        currentPassword,
        user.password_hash
      );

    if (!currentMatches) {
      return res.status(400).json({
        success: false,
        message:
          "Current password is incorrect.",
      });
    }

    const newPasswordHash =
      await bcrypt.hash(
        newPassword,
        BCRYPT_SALT_ROUNDS
      );

    // Only update if the hash has not changed since it was checked.
    const updateResult =
      await pool.query(
        `
        UPDATE users
        SET
          password_hash = $1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
          AND password_hash = $3
        RETURNING id, role
        `,
        [
          newPasswordHash,
          user.id,
          user.password_hash,
        ]
      );

    if (updateResult.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message:
          "Your password was changed by another session. Please log in again.",
      });
    }

    const token =
      generateToken({
        id: user.id,
        role: user.role,
        password_hash: newPasswordHash,
      });

    return res.status(200).json({
      success: true,
      message:
        "Password changed successfully. Other sessions have been signed out.",
      token,
    });
  } catch (error) {
    console.error(
      "Change password error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to change password.",
    });
  }
};
/*
|--------------------------------------------------------------------------
| PASSWORD RESET
|--------------------------------------------------------------------------
| - The raw token (32 random bytes) only exists in the emailed link.
| - Only its SHA-256 hash is stored in password_reset_tokens.
| - Tokens expire after 15 minutes and are single-use.
| - Responses never reveal whether an email address is registered.
| - The link uses a URL fragment (#token=...) so the token is not sent to
|   the frontend host or written to its request logs.
|--------------------------------------------------------------------------
*/

const RESET_TOKEN_TTL_MINUTES = 15;

const RESET_REQUEST_COOLDOWN_SECONDS = 60;

const RESET_MAX_REQUESTS_PER_HOUR = 5;

const FORGOT_PASSWORD_MIN_RESPONSE_MS = 3500;

const EMAIL_PATTERN =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RESET_TOKEN_PATTERN =
  /^[A-Za-z0-9_-]{43}$/;

const INVALID_RESET_LINK_MESSAGE =
  "This password reset link is invalid or has expired. Please request a new one.";

const hashResetToken = (token) => {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
};

const escapeHtml = (value) => {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

/*
| The reset link is built only from configuration, never from request
| headers, so it cannot be redirected to another site.
*/
const getPasswordResetBaseUrl = () => {
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.replace(/\/+$/, "");
  }

  if (
    process.env.VERCEL ||
    process.env.NODE_ENV === "production"
  ) {
    return null;
  }

  return "http://localhost:5173";
};

const waitUntil = (timestamp) => {
  const remaining = timestamp - Date.now();

  return remaining > 0
    ? new Promise((resolve) => setTimeout(resolve, remaining))
    : Promise.resolve();
};

const sendPasswordResetEmail = async ({ user, resetUrl }) => {
  const name = escapeHtml(user.full_name || "there");
  const safeUrl = escapeHtml(resetUrl);

  return sendEmail({
    to: user.email,
    subject: "Reset your InternShipHub password",
    text: [
      `Hi ${user.full_name || "there"},`,
      "",
      "We received a request to reset your InternShipHub password.",
      `Open this link within ${RESET_TOKEN_TTL_MINUTES} minutes to choose a new password:`,
      resetUrl,
      "",
      "If you did not request this, you can ignore this email. Your password will not change.",
      "",
      "InternShipHub - Opportunities Without Borders",
    ].join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#0f172a">
        <h2 style="color:#2563eb">InternShipHub</h2>
        <p>Hi ${name},</p>
        <p>We received a request to reset your InternShipHub password.</p>
        <p>This link expires in ${RESET_TOKEN_TTL_MINUTES} minutes and can be used only once.</p>
        <p style="margin:28px 0">
          <a href="${safeUrl}" style="background:#2563eb;color:#ffffff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Reset Password</a>
        </p>
        <p style="font-size:13px;color:#64748b">If the button does not work, copy this link into your browser:<br>${safeUrl}</p>
        <p style="font-size:13px;color:#64748b">If you did not request this, you can ignore this email. Your password will not change.</p>
      </div>
    `,
  });
};

/*
|--------------------------------------------------------------------------
| FORGOT PASSWORD
|--------------------------------------------------------------------------
| POST /api/auth/forgot-password  { email }
|--------------------------------------------------------------------------
*/

export const forgotPassword = async (
  req,
  res
) => {
  const startedAt = Date.now();

  const { email } = req.body || {};

  const normalizedEmail =
    typeof email === "string"
      ? email.trim()
      : "";

  if (
    !normalizedEmail ||
    normalizedEmail.length > 254 ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    return res.status(400).json({
      success: false,
      message:
        "Please enter a valid email address.",
    });
  }

  // Server-side log only; the response is identical for every outcome.
  let outcome = "account_not_found";

  try {
    const user =
      await findUserByEmail(normalizedEmail);

    if (user && !user.is_active) {
      outcome = "account_inactive";
    }

    if (user && user.is_active) {
      const baseUrl =
        getPasswordResetBaseUrl();

      if (!baseUrl || !isEmailConfigured()) {
        outcome = "not_configured";

        console.warn(
          "Password reset email not sent: FRONTEND_URL or the email service is not configured."
        );
      } else {
        const recentResult =
          await pool.query(
            `
            SELECT
              COUNT(*)::int AS hour_count,
              COALESCE(
                MAX(created_at) > NOW() - make_interval(secs => $2),
                false
              ) AS too_soon
            FROM password_reset_tokens
            WHERE user_id = $1
              AND created_at > NOW() - INTERVAL '1 hour'
            `,
            [
              user.id,
              RESET_REQUEST_COOLDOWN_SECONDS,
            ]
          );

        const { hour_count: hourCount, too_soon: tooSoon } =
          recentResult.rows[0];

        outcome = "rate_limited";

        if (
          !tooSoon &&
          hourCount < RESET_MAX_REQUESTS_PER_HOUR
        ) {
          const token =
            crypto.randomBytes(32).toString("base64url");

          // Older unused links stop working when a new one is issued.
          await pool.query(
            `
            UPDATE password_reset_tokens
            SET used_at = NOW()
            WHERE user_id = $1
              AND used_at IS NULL
            `,
            [user.id]
          );

          await pool.query(
            `
            DELETE FROM password_reset_tokens
            WHERE expires_at < NOW() - INTERVAL '1 day'
            `
          );

          await pool.query(
            `
            INSERT INTO password_reset_tokens (
              user_id,
              token_hash,
              expires_at
            )
            VALUES (
              $1,
              $2,
              NOW() + make_interval(mins => $3)
            )
            `,
            [
              user.id,
              hashResetToken(token),
              RESET_TOKEN_TTL_MINUTES,
            ]
          );

          const sent =
            await sendPasswordResetEmail({
              user,
              resetUrl:
                `${baseUrl}/reset-password#token=${token}`,
            });

          outcome = sent
            ? "email_sent"
            : "email_failed";
        }
      }
    }
  } catch (error) {
    console.error(
      "Forgot password error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to process the request. Please try again later.",
    });
  }

  console.info(
    "Forgot password outcome:",
    outcome
  );

  // Similar response time whether or not the account exists.
  await waitUntil(
    startedAt + FORGOT_PASSWORD_MIN_RESPONSE_MS
  );

  return res.status(200).json({
    success: true,
    message:
      "If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.",
  });
};

/*
|--------------------------------------------------------------------------
| RESET PASSWORD
|--------------------------------------------------------------------------
| POST /api/auth/reset-password  { token, newPassword, confirmPassword }
|--------------------------------------------------------------------------
*/

export const resetPassword = async (
  req,
  res
) => {
  const {
    token,
    newPassword,
    confirmPassword,
  } = req.body || {};

  if (
    typeof token !== "string" ||
    !RESET_TOKEN_PATTERN.test(token)
  ) {
    return res.status(400).json({
      success: false,
      message: INVALID_RESET_LINK_MESSAGE,
    });
  }

  const policyError =
    validateNewPassword(newPassword);

  if (policyError) {
    return res.status(400).json({
      success: false,
      message: policyError,
    });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({
      success: false,
      message:
        "New password and confirm password do not match.",
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    // Atomically consume the token so it can only be used once.
    const tokenResult =
      await client.query(
        `
        UPDATE password_reset_tokens
        SET used_at = NOW()
        WHERE token_hash = $1
          AND used_at IS NULL
          AND expires_at > NOW()
        RETURNING user_id
        `,
        [hashResetToken(token)]
      );

    if (tokenResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: INVALID_RESET_LINK_MESSAGE,
      });
    }

    const userResult =
      await client.query(
        `
        SELECT id, email, is_active, password_hash
        FROM users
        WHERE id = $1
        LIMIT 1
        FOR UPDATE
        `,
        [tokenResult.rows[0].user_id]
      );

    const user =
      userResult.rows[0];

    if (!user || !user.is_active) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: INVALID_RESET_LINK_MESSAGE,
      });
    }

    if (
      user.password_hash &&
      (await bcrypt.compare(
        newPassword,
        user.password_hash
      ))
    ) {
      // Rolled back, so the link can still be used with another password.
      await client.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message:
          "New password must be different from your current password.",
      });
    }

    const newPasswordHash =
      await bcrypt.hash(
        newPassword,
        BCRYPT_SALT_ROUNDS
      );

    // A new hash also invalidates every existing login token (pv claim).
    await client.query(
      `
      UPDATE users
      SET
        password_hash = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [newPasswordHash, user.id]
    );

    await client.query(
      `
      UPDATE password_reset_tokens
      SET used_at = NOW()
      WHERE user_id = $1
        AND used_at IS NULL
      `,
      [user.id]
    );

    await client.query("COMMIT");

    // Lifts any login lock for this email (best effort, after commit).
    await clearLoginAttempts(user.email);

    return res.status(200).json({
      success: true,
      message:
        "Your password has been reset successfully. You can now log in with your new password.",
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error(
      "Reset password error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to reset password. Please try again later.",
    });
  } finally {
    client?.release();
  }
};
