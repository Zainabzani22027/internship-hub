import crypto from "crypto";
import jwt from "jsonwebtoken";

/*
|--------------------------------------------------------------------------
| PASSWORD FINGERPRINT
|--------------------------------------------------------------------------
| A short, non-reversible HMAC of the user's current password hash is
| stored in every JWT ("pv" claim). When the password changes, the
| fingerprint changes and all previously issued tokens stop working.
| The password hash itself is never placed in the token.
|--------------------------------------------------------------------------
*/

export const getPasswordFingerprint = (passwordHash) => {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(passwordHash || "NO_PASSWORD")
    .digest("base64url")
    .slice(0, 22);
};

/*
|--------------------------------------------------------------------------
| GENERATE APP TOKEN
|--------------------------------------------------------------------------
| `user` must contain id and role. `password_hash` may be null for
| Google/Apple-only accounts.
|--------------------------------------------------------------------------
*/

export const generateToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      pv: getPasswordFingerprint(user.password_hash),
    },
    process.env.JWT_SECRET,
    {
      expiresIn:
        process.env.JWT_EXPIRES_IN || "7d",
    }
  );
};

export const isTokenFingerprintValid = (tokenFingerprint, passwordHash) => {
  if (typeof tokenFingerprint !== "string") {
    return false;
  }

  const expected = Buffer.from(getPasswordFingerprint(passwordHash));
  const received = Buffer.from(tokenFingerprint);

  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received)
  );
};
