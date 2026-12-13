/*
|--------------------------------------------------------------------------
| VALIDATE ID PARAMETER
|--------------------------------------------------------------------------
| Route parameters such as `:id` must be positive integers that fit in a
| PostgreSQL INTEGER column. Anything else (letters, negative numbers,
| decimals, huge numbers) is rejected with 400 before it reaches the
| database, instead of causing a database error (500).
|--------------------------------------------------------------------------
*/

const MAX_POSTGRES_INTEGER = 2147483647;

export const isValidId = (value) =>
  typeof value === "string" &&
  /^[1-9]\d{0,9}$/.test(value) &&
  Number(value) <= MAX_POSTGRES_INTEGER;

export const validateIdParam = (name = "id") => (req, res, next) => {
  if (!isValidId(req.params[name])) {
    return res.status(400).json({
      success: false,
      message: "Invalid ID.",
    });
  }

  next();
};
