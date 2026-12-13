import express from "express";

import { createReport } from "../controllers/reportController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| SUBMIT A REPORT (students only)
|--------------------------------------------------------------------------
*/

router.post(
  "/",
  protect,
  authorize("STUDENT"),
  createReport
);

export default router;
