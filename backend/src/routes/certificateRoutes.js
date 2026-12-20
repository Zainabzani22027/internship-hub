import express from "express";

import {
  issueCertificate,
  getStudentCertificates,
  getStudentCompletedApplications,
  saveCertificateFullName,
  verifyCertificate,
} from "../controllers/certificateController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import { validateIdParam } from "../middleware/validateIdParam.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| ISSUE CERTIFICATE
|--------------------------------------------------------------------------
| Company only
*/

router.post(
  "/issue/:applicationId",
  protect,
  authorize("COMPANY"),
  validateIdParam("applicationId"),
  issueCertificate
);


/*
|--------------------------------------------------------------------------
| GET STUDENT CERTIFICATES
|--------------------------------------------------------------------------
| Student only
*/

router.get(
  "/student",
  protect,
  authorize("STUDENT"),
  getStudentCertificates
);

router.get(
  "/student/completed-applications",
  protect,
  authorize("STUDENT"),
  getStudentCompletedApplications
);

router.put(
  "/student/name/:applicationId",
  protect,
  authorize("STUDENT"),
  validateIdParam("applicationId"),
  saveCertificateFullName
);


/*
|--------------------------------------------------------------------------
| VERIFY CERTIFICATE
|--------------------------------------------------------------------------
| Public endpoint
*/

router.get(
  "/verify/:certificateId",
  verifyCertificate
);

export default router;