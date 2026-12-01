/*
|--------------------------------------------------------------------------
| PASSWORD POLICY
|--------------------------------------------------------------------------
| Shared rules for new passwords (change password, admin creation).
| bcrypt only uses the first 72 bytes, so longer passwords are rejected.
|--------------------------------------------------------------------------
*/

export const BCRYPT_SALT_ROUNDS = 12;

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_MAX_BYTES = 72;

export const validateNewPassword = (password) => {
  if (typeof password !== "string" || password.length === 0) {
    return "New password is required.";
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    return `New password must contain at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return `New password must not be longer than ${PASSWORD_MAX_BYTES} bytes.`;
  }

  if (/\s/.test(password)) {
    return "New password must not contain spaces.";
  }

  if (
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return "New password must include an uppercase letter, a lowercase letter, a number and a special character.";
  }

  return null;
};
