import { Router } from "express";
import { requireAdminOnly } from "../middleware/auth.js";
import { getDashboard } from "../controllers/dashboardController.js";
const router = Router();
router.use(requireAdminOnly);
router.get("/", getDashboard);
export default router;
