/*
|--------------------------------------------------------------------------
| PRIVATE FILE URL SANITIZER
|--------------------------------------------------------------------------
| Cloudinary returns "authenticated" asset URLs with a permanent signature
| segment (".../authenticated/s--AbC123--/v1/...").  Anyone holding such a
| URL can download the file forever, so it behaves like a public link.
|
| CVs must only be readable through the protected endpoints, which build a
| short-lived signed download on the server.  This module removes the
| signature segment from private asset URLs so the permanent link is never
| stored in new records or sent to a browser.  Public ("upload") assets such
| as profile images are left untouched.
|--------------------------------------------------------------------------
*/

const SIGNED_PRIVATE_URL =
  /(https:\/\/res\.cloudinary\.com\/[^/\s"]+\/(?:image|raw|video)\/(?:authenticated|private)\/)s--[^/\s"]+--\//g;

export const stripCloudinarySignature = (value) =>
  typeof value === "string"
    ? value.replace(SIGNED_PRIVATE_URL, "$1")
    : value;

// Express middleware: sanitizes every JSON response body.
export const sanitizeJsonResponses = (req, res, next) => {
  const originalJson = res.json.bind(res);

  res.json = (body) =>
    originalJson(
      body && typeof body === "object"
        ? JSON.parse(
            JSON.stringify(body, (key, value) =>
              stripCloudinarySignature(value)
            )
          )
        : body
    );

  next();
};
