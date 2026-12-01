import bcrypt from "bcryptjs";
import pool from "./config/db.js";
import dotenv from "dotenv";

import {
  BCRYPT_SALT_ROUNDS,
  validateNewPassword,
} from "./utils/passwordPolicy.js";

dotenv.config();

/*
|--------------------------------------------------------------------------
| CREATE FIRST ADMIN ACCOUNT
|--------------------------------------------------------------------------
| Usage (from the backend folder):
|   ADMIN_EMAIL=... ADMIN_PASSWORD=... node src/createAdmin.js
|
| - Credentials are read from environment variables only.
| - If an account with ADMIN_EMAIL already exists, nothing is changed.
| - Passwords and password hashes are never printed.
|--------------------------------------------------------------------------
*/

const createAdmin = async () => {
  try {
    const fullName =
      process.env.ADMIN_FULL_NAME?.trim() ||
      "InternShip Hub Admin";

    const email =
      process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";

    const password =
      process.env.ADMIN_PASSWORD || "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error("Set a valid ADMIN_EMAIL environment variable.");
      process.exitCode = 1;
      return;
    }

    const passwordError =
      validateNewPassword(password);

    if (passwordError) {
      console.error(
        `ADMIN_PASSWORD is not valid: ${passwordError.replace(/^New password/, "Password")}`
      );
      process.exitCode = 1;
      return;
    }

    const existingAdmin = await pool.query(
      `
      SELECT id
      FROM users
      WHERE LOWER(email) = LOWER($1)
      LIMIT 1
      `,
      [email]
    );

    if (existingAdmin.rows.length > 0) {
      console.log(
        "An account with this email already exists. No changes were made."
      );
      return;
    }

    const passwordHash = await bcrypt.hash(
      password,
      BCRYPT_SALT_ROUNDS
    );

    const result = await pool.query(
      `
      INSERT INTO users (
        full_name,
        email,
        password_hash,
        role,
        auth_provider,
        is_active
      )
      VALUES (
        $1,
        $2,
        $3,
        'ADMIN',
        'EMAIL',
        TRUE
      )
      RETURNING id
      `,
      [
        fullName,
        email,
        passwordHash,
      ]
    );

    console.log(
      `Admin account created successfully (user id ${result.rows[0].id}).`
    );
  } catch (error) {
    console.error("Create admin error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

createAdmin();
