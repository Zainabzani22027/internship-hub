import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";

// API Routes
import healthRoutes from "./routes/healthRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import companyRoutes from "./routes/companyRoutes.js";
import adminCompanyRoutes from "./routes/adminCompanyRoutes.js";
import internshipRoutes from "./routes/internshipRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import adminInternshipRoutes from "./routes/adminInternshipRoutes.js";
import studentInternshipRoutes from "./routes/studentInternshipRoutes.js";
import applicationRoutes from "./routes/applicationRoutes.js";
import companyApplicationRoutes from "./routes/companyApplicationRoutes.js";
import savedInternshipRoutes from "./routes/savedInternshipRoutes.js";
import certificateRoutes from "./routes/certificateRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import studentProfileRoutes from "./routes/studentProfileRoutes.js";
import { sanitizeJsonResponses } from "./utils/sanitizeFileUrls.js";

dotenv.config();

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/*
|--------------------------------------------------------------------------
| BASIC SECURITY HEADERS
|--------------------------------------------------------------------------
*/

app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

/*
|--------------------------------------------------------------------------
| CORS
|--------------------------------------------------------------------------
*/

const normalizeOrigin = (value) =>
  String(value || "").trim().replace(/\/+$/, "");

const IS_DEPLOYED =
  Boolean(process.env.VERCEL) ||
  process.env.NODE_ENV === "production";

// Only the configured frontend (and, outside production, the local Vite
// dev server) may call this API from a browser.
const allowedOrigins = new Set(
  [
    normalizeOrigin(process.env.FRONTEND_URL),
    ...(IS_DEPLOYED
      ? []
      : ["http://localhost:5173", "http://127.0.0.1:5173"]),
  ].filter(Boolean)
);

if (IS_DEPLOYED && allowedOrigins.size === 0) {
  console.warn(
    "CORS: FRONTEND_URL is not set, so no browser origin is allowed."
  );
}

app.use(
  cors({
    // Requests without an Origin header (curl, health checks, server-to-
    // server, OAuth redirects) are not browser cross-origin requests.
    // Other origins simply receive no CORS headers.
    origin: (origin, callback) =>
      callback(
        null,
        !origin || allowedOrigins.has(normalizeOrigin(origin))
      ),
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

/*
|--------------------------------------------------------------------------
| BODY PARSING
|--------------------------------------------------------------------------
*/

app.use(express.json());

// Never send permanent private-file (CV) links to a browser.
app.use(sanitizeJsonResponses);

app.use(
  express.urlencoded({
    extended: true,
  })
);

/*
|--------------------------------------------------------------------------
| UPLOADED FILES
|--------------------------------------------------------------------------
*/

// Only profile images are public. CVs are served by protected endpoints.
app.use(
  "/uploads/profile-images",
  express.static(
    path.join(__dirname, "../uploads/profile-images")
  )
);

/*
|--------------------------------------------------------------------------
| ROOT API
|--------------------------------------------------------------------------
*/

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to InternShip Hub API",
    status: "Backend is running",
  });
});

/*
|--------------------------------------------------------------------------
| HEALTH
|--------------------------------------------------------------------------
*/

app.use("/api/health", healthRoutes);

/*
|--------------------------------------------------------------------------
| AUTHENTICATION
|--------------------------------------------------------------------------
*/

app.use("/api/auth", authRoutes);

/*
|--------------------------------------------------------------------------
| STUDENT
|--------------------------------------------------------------------------
*/

app.use("/api/students", studentRoutes);

app.use(
  "/api/student",
  studentProfileRoutes
);

/*
|--------------------------------------------------------------------------
| COMPANY
|--------------------------------------------------------------------------
*/

app.use("/api/companies", companyRoutes);

/*
|--------------------------------------------------------------------------
| ADMIN COMPANY VERIFICATION
|--------------------------------------------------------------------------
*/

app.use("/api/admin", adminCompanyRoutes);

/*
|--------------------------------------------------------------------------
| CATEGORIES
|--------------------------------------------------------------------------
*/

app.use(
  "/api/categories",
  categoryRoutes
);

/*
|--------------------------------------------------------------------------
| INTERNSHIPS
|--------------------------------------------------------------------------
*/

app.use(
  "/api/internships",
  internshipRoutes
);

app.use(
  "/api/admin",
  adminInternshipRoutes
);

app.use(
  "/api/student",
  studentInternshipRoutes
);

/*
|--------------------------------------------------------------------------
| APPLICATIONS
|--------------------------------------------------------------------------
*/

app.use(
  "/api/applications",
  applicationRoutes
);

app.use(
  "/api/company",
  companyApplicationRoutes
);

/*
|--------------------------------------------------------------------------
| SAVED INTERNSHIPS
|--------------------------------------------------------------------------
*/

app.use(
  "/api/saved-internships",
  savedInternshipRoutes
);

/*
|--------------------------------------------------------------------------
| CERTIFICATES
|--------------------------------------------------------------------------
*/

app.use(
  "/api/certificates",
  certificateRoutes
);

/*
|--------------------------------------------------------------------------
| NOTIFICATIONS
|--------------------------------------------------------------------------
*/

app.use(
  "/api/notifications",
  notificationRoutes
);

/*
|--------------------------------------------------------------------------
| REPORTS (students report internships / companies)
|--------------------------------------------------------------------------
*/

app.use("/api/reports", reportRoutes);

/*
|--------------------------------------------------------------------------
| ADMIN
|--------------------------------------------------------------------------
*/

app.use(
  "/api/admin",
  adminRoutes
);

/*
|--------------------------------------------------------------------------
| 404
|--------------------------------------------------------------------------
*/

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found.",
    path: req.originalUrl,
  });
});

/*
|--------------------------------------------------------------------------
| GLOBAL ERROR HANDLER
|--------------------------------------------------------------------------
*/

// Express requires four parameters to recognise an error handler.
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  // Upload limits (for example, a file that is too large).
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message:
        error.code === "LIMIT_FILE_SIZE"
          ? "The selected file is too large."
          : "Invalid file upload.",
    });
  }

  // Client errors such as malformed JSON or a rejected file type.
  const status = error.status || error.statusCode;

  if (status >= 400 && status < 500) {
    return res.status(status).json({
      success: false,
      message: error.expose
        ? error.message
        : "Invalid request.",
    });
  }

  console.error(
    "Global server error:",
    error
  );

  res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
});

export default app;