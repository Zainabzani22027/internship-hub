import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import pool from "../config/db.js";
import { stripCloudinarySignature } from "../utils/sanitizeFileUrls.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const localUploadRoot = path.resolve(__dirname, "../../uploads");

/*
|--------------------------------------------------------------------------
| CLOUDINARY
|--------------------------------------------------------------------------
| CVs are stored as "raw" files with delivery type "authenticated": their
| URLs do not work without a signature, so a CV can only be read through
| the protected endpoints below (owner student or the company the student
| applied to). Profile images stay public because they are shown in pages.
|--------------------------------------------------------------------------
*/

const getCloudinaryConfig = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  return cloudName && apiKey && apiSecret
    ? { cloudName, apiKey, apiSecret }
    : null;
};

const signCloudinaryParams = (params, apiSecret) => {
  const source = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return crypto.createHash("sha1").update(source + apiSecret).digest("hex");
};

const uploadToCloudinary = async (file, folder, resourceType, deliveryType) => {
  const config = getCloudinaryConfig();
  if (!config) return null;

  const extension = path.extname(file.originalname || "").toLowerCase();
  const params = {
    public_id: `${folder}/${crypto.randomUUID()}${resourceType === "raw" ? extension : ""}`,
    timestamp: Math.floor(Date.now() / 1000),
    type: deliveryType,
  };

  const form = new FormData();
  form.append("file", new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  form.append("api_key", config.apiKey);
  for (const [key, value] of Object.entries(params)) form.append(key, String(value));
  form.append("signature", signCloudinaryParams(params, config.apiSecret));

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`,
    { method: "POST", body: form }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.secure_url) {
    console.error("Cloudinary upload failed. HTTP status:", response.status);
    throw new Error("Cloud file upload failed. Please try again.");
  }

  // Do not keep the permanent signed link: CVs are read through the protected
  // endpoints, which sign a short-lived download request on the server.
  return stripCloudinarySignature(data.secure_url);
};

// https://res.cloudinary.com/<cloud>/<resource>/<type>/[s--sig--/][v123/]<public_id>
const CLOUDINARY_ASSET_PATTERN =
  /^https:\/\/res\.cloudinary\.com\/([^/]+)\/(image|raw|video)\/(upload|authenticated|private)\/(?:s--[^/]+--\/)?(?:v\d+\/)?(.+)$/;

/*
| Builds a short-lived signed API download URL. It works for authenticated
| CVs and also for older public PDF uploads whose direct delivery URL is
| blocked by Cloudinary (the previous "401 Access Denied" problem).
*/
const getCloudinaryDownloadUrl = (fileUrl) => {
  const config = getCloudinaryConfig();
  const match = String(fileUrl || "").match(CLOUDINARY_ASSET_PATTERN);
  if (!config || !match || match[1] !== config.cloudName) return null;

  const [, , resourceType, deliveryType, assetPath] = match;
  const decodedPath = decodeURIComponent(assetPath);
  let publicId = decodedPath;
  let format = "";

  if (resourceType !== "raw") {
    const extension = path.extname(decodedPath);
    publicId = decodedPath.slice(0, decodedPath.length - extension.length);
    format = extension.replace(".", "");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    expires_at: timestamp + 300,
    public_id: publicId,
    timestamp,
    type: deliveryType,
    ...(format ? { format } : {}),
  };

  const query = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
    api_key: config.apiKey,
    signature: signCloudinaryParams(params, config.apiSecret),
  });

  return `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/download?${query}`;
};

const CV_CONTENT_TYPES = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// Vercel functions cannot return bodies larger than about 4.5 MB.
const MAX_CV_RESPONSE_BYTES = 4.4 * 1024 * 1024;

const readStoredCV = async (cvUrl) => {
  if (cvUrl.startsWith("/uploads/")) {
    const relativePath = cvUrl.replace(/^\/uploads\//, "");
    const fullPath = path.resolve(localUploadRoot, relativePath);
    if (!fullPath.startsWith(`${localUploadRoot}${path.sep}`)) return null;

    try {
      return await fs.readFile(fullPath);
    } catch {
      return null;
    }
  }

  const downloadUrl = getCloudinaryDownloadUrl(cvUrl);
  if (!downloadUrl) return null;

  const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) {
    console.error("CV download from storage failed. HTTP status:", response.status);
    return null;
  }

  return Buffer.from(await response.arrayBuffer());
};

const sendCV = async (res, cvUrl, ownerName) => {
  if (!cvUrl) {
    return res.status(404).json({ success: false, message: "No CV has been uploaded." });
  }

  const file = await readStoredCV(cvUrl);

  if (!file) {
    return res.status(404).json({
      success: false,
      message: "The CV file is not available. The student needs to upload it again.",
    });
  }

  if (file.length > MAX_CV_RESPONSE_BYTES) {
    return res.status(413).json({
      success: false,
      message: "This CV is too large to open. The student needs to upload a file under 4 MB.",
    });
  }

  const extension = path.extname(new URL(cvUrl, "http://local").pathname).toLowerCase();
  const contentType = CV_CONTENT_TYPES[extension] || "application/pdf";
  const safeName = String(ownerName || "Student").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 60) || "Student";

  res.setHeader("Content-Type", contentType);
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${safeName}_CV${CV_CONTENT_TYPES[extension] ? extension : ".pdf"}"`
  );
  res.setHeader("Cache-Control", "private, no-store");

  return res.status(200).send(file);
};

const saveUploadedFile = async (file, folder, resourceType, deliveryType = "upload") => {
  const cloudUrl = await uploadToCloudinary(file, folder, resourceType, deliveryType);
  if (cloudUrl) return cloudUrl;

  if (process.env.VERCEL) {
    throw new Error("File storage is not configured for production. Add Cloudinary environment variables.");
  }

  const targetDirectory = path.join(localUploadRoot, folder);
  await fs.mkdir(targetDirectory, { recursive: true });

  const extension = path.extname(file.originalname || "").toLowerCase();
  const filename = `${Date.now()}-${crypto.randomUUID()}${extension}`;
  await fs.writeFile(path.join(targetDirectory, filename), file.buffer);

  return `/uploads/${folder}/${filename}`;
};

const deleteLocalUpload = async (url) => {
  if (!url || !url.startsWith("/uploads/")) return;
  const relativePath = url.replace(/^\/uploads\//, "");
  const fullPath = path.resolve(localUploadRoot, relativePath);
  if (!fullPath.startsWith(`${localUploadRoot}${path.sep}`)) return;
  try {
    await fs.unlink(fullPath);
  } catch {
    // File cleanup is best-effort.
  }
};

export const uploadStudentCV = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please select a CV file." });
    }

    const cvUrl = await saveUploadedFile(req.file, "cv", "raw", "authenticated");
    const result = await pool.query(
      `
      UPDATE student_profiles
      SET cv_url = $1, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = $2
      RETURNING cv_url
      `,
      [cvUrl, req.user.id]
    );

    if (!result.rows.length) {
      await deleteLocalUpload(cvUrl);
      return res.status(404).json({ success: false, message: "Student profile not found." });
    }

    return res.status(200).json({
      success: true,
      message: "CV uploaded successfully.",
      cvUrl: result.rows[0].cv_url,
      fileName: req.file.originalname,
    });
  } catch (error) {
    console.error("Upload student CV error:", error.message);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to upload CV.",
    });
  }
};

/*
|--------------------------------------------------------------------------
| VIEW CV (PROTECTED)
|--------------------------------------------------------------------------
| GET /api/students/profile/cv                          own CV (STUDENT)
| GET /api/company/applications/:applicationId/cv       applicant CV (COMPANY)
|--------------------------------------------------------------------------
*/

export const getMyCV = async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT sp.cv_url, u.full_name
      FROM student_profiles sp
      INNER JOIN users u ON u.id = sp.user_id
      WHERE sp.user_id = $1
      LIMIT 1
      `,
      [req.user.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: "Student profile not found." });
    }

    return await sendCV(res, result.rows[0].cv_url, result.rows[0].full_name);
  } catch (error) {
    console.error("Get own CV error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to open the CV." });
  }
};

export const getApplicationCV = async (req, res) => {
  try {
    const { applicationId } = req.params;

    if (!/^[1-9]\d*$/.test(String(applicationId))) {
      return res.status(400).json({ success: false, message: "Invalid application ID." });
    }

    // Only the company that owns the internship can read the applicant's CV.
    const result = await pool.query(
      `
      SELECT sp.cv_url, u.full_name
      FROM applications a
      INNER JOIN internships i ON a.internship_id = i.id
      INNER JOIN companies c ON i.company_id = c.id
      INNER JOIN student_profiles sp ON a.student_id = sp.id
      INNER JOIN users u ON sp.user_id = u.id
      WHERE a.id = $1
        AND c.user_id = $2
      LIMIT 1
      `,
      [applicationId, req.user.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: "Application not found." });
    }

    return await sendCV(res, result.rows[0].cv_url, result.rows[0].full_name);
  } catch (error) {
    console.error("Get application CV error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to open the CV." });
  }
};

export const uploadStudentProfileImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please select a profile image." });
    }

    const imageUrl = await saveUploadedFile(req.file, "profile-images", "image");
    const result = await pool.query(
      `
      UPDATE student_profiles
      SET profile_image_url = $1, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = $2
      RETURNING profile_image_url
      `,
      [imageUrl, req.user.id]
    );

    if (!result.rows.length) {
      await deleteLocalUpload(imageUrl);
      return res.status(404).json({ success: false, message: "Student profile not found." });
    }

    return res.status(200).json({
      success: true,
      message: "Profile image updated successfully.",
      imageUrl: result.rows[0].profile_image_url,
    });
  } catch (error) {
    console.error("Upload student profile image error:", error.message);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to upload profile image.",
    });
  }
};
