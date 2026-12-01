import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { isTokenFingerprintValid } from "../utils/authToken.js";

/*
|--------------------------------------------------------------------------
| PROTECT
|--------------------------------------------------------------------------
| 1. Verifies the JWT signature and expiry.
| 2. Loads the user from the database (source of truth for role/status).
| 3. Rejects deleted or inactive users.
| 4. Rejects tokens issued before the user's last password change.
|--------------------------------------------------------------------------
*/

export const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  const token = authHeader.split(" ")[1];

  let decoded;

  try {
    decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }

  try {
    const result = await pool.query(
      `
      SELECT id, role, is_active, password_hash
      FROM users
      WHERE id = $1
      LIMIT 1
      `,
      [decoded.id]
    );

    const user = result.rows[0];

    if (
      !user ||
      !isTokenFingerprintValid(decoded.pv, user.password_hash)
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please log in again.",
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: "Your account is currently inactive.",
      });
    }

    req.user = {
      id: user.id,
      role: user.role,
    };

    next();
  } catch (error) {
    console.error("Authentication check error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to verify authentication.",
    });
  }
};

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to access this resource.",
      });
    }

    next();
  };
};
