import express from "express";

import {
  applyForInternship,
  updateApplicationStatus,
  getStudentApplications,
} from "../controllers/applicationController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import { validateIdParam } from "../middleware/validateIdParam.js";

const router = express.Router();

router.post(
  "/:internshipId",
  protect,
  authorize("STUDENT"),
  validateIdParam("internshipId"),
  applyForInternship
);

router.get(
  "/student",
  protect,
  authorize("STUDENT"),
  getStudentApplications
);

router.put(
  "/:id/status",
  protect,
  authorize("COMPANY"),
  validateIdParam("id"),
  updateApplicationStatus
);

export default router;