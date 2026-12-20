import express from "express";

import {
  createInternship,
  getCompanyInternships,
  getInternshipById,
  updateCompanyInternship,
  closeCompanyInternship,
  deleteCompanyInternship,
} from "../controllers/internshipController.js";

import { protect, authorize } from "../middleware/authMiddleware.js";

import { validateIdParam } from "../middleware/validateIdParam.js";

const router = express.Router();

router.post("/", protect, authorize("COMPANY"), createInternship);
router.get("/company", protect, authorize("COMPANY"), getCompanyInternships);
router.put("/:id/close", protect, authorize("COMPANY"), validateIdParam("id"), closeCompanyInternship);
router.delete("/:id", protect, authorize("COMPANY"), validateIdParam("id"), deleteCompanyInternship);
router.get("/:id", protect, authorize("COMPANY", "STUDENT", "ADMIN"), validateIdParam("id"), getInternshipById);
router.put("/:id", protect, authorize("COMPANY"), validateIdParam("id"), updateCompanyInternship);

export default router;
