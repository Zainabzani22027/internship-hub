import express from "express";

import {
  getDashboardStats,
  getAdminStudents,
  updateAdminStudent,
  updateUserStatus,
  getAdminApplications,
} from "../controllers/adminController.js";

import {
  getAdminReports,
  reviewReport,
} from "../controllers/reportController.js";

// Company verification routes live in adminCompanyRoutes.js and
// internship review routes in adminInternshipRoutes.js (both mounted
// on /api/admin in app.js), so they are not registered here again.

import {
  getAdminCertificates,
  updateAdminCertificateStatus,
} from "../controllers/adminCertificateController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import { validateIdParam } from "../middleware/validateIdParam.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| ADMIN DASHBOARD
|--------------------------------------------------------------------------
*/

router.get(
  "/dashboard",
  protect,
  authorize("ADMIN"),
  getDashboardStats
);

/*
|--------------------------------------------------------------------------
| ADMIN STUDENTS
|--------------------------------------------------------------------------
*/

router.get(
  "/students",
  protect,
  authorize("ADMIN"),
  getAdminStudents
);

router.put(
  "/students/:id",
  protect,
  authorize("ADMIN"),
  validateIdParam("id"),
  updateAdminStudent
);

router.put(
  "/users/:id/status",
  protect,
  authorize("ADMIN"),
  validateIdParam("id"),
  updateUserStatus
);

/*
|--------------------------------------------------------------------------
| ADMIN CERTIFICATES
|--------------------------------------------------------------------------
*/

router.get(
  "/certificates",
  protect,
  authorize("ADMIN"),
  getAdminCertificates
);

router.put(
  "/certificates/:id/status",
  protect,
  authorize("ADMIN"),
  validateIdParam("id"),
  updateAdminCertificateStatus
);

/*
|--------------------------------------------------------------------------
| ADMIN REPORTS
|--------------------------------------------------------------------------
*/

router.get(
  "/reports",
  protect,
  authorize("ADMIN"),
  getAdminReports
);

router.put(
  "/reports/:id",
  protect,
  authorize("ADMIN"),
  validateIdParam("id"),
  reviewReport
);

/*
|--------------------------------------------------------------------------
| ADMIN APPLICATIONS (view only)
|--------------------------------------------------------------------------
*/

router.get(
  "/applications",
  protect,
  authorize("ADMIN"),
  getAdminApplications
);

export default router;