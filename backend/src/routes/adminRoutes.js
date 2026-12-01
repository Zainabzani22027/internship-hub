import express from "express";

import {
  getDashboardStats,
  getAdminStudents,
  updateAdminStudent,
  updateUserStatus,
  getReports,
} from "../controllers/adminController.js";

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
  updateAdminStudent
);

router.put(
  "/users/:id/status",
  protect,
  authorize("ADMIN"),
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
  getReports
);

export default router;