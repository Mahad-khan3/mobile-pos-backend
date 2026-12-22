import { Router } from "express";
import { requireAdminOnly } from "../middleware/auth.js";
import { getReportSummary } from "../controllers/reportController.js";
const router = Router();
router.use(requireAdminOnly);
router.get("/summary", getReportSummary);
export default router;
