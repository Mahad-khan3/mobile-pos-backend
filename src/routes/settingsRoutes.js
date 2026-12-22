import { Router } from "express";
import { requireAdmin, requireAdminOnly } from "../middleware/auth.js";
import { getShopSettings, saveShopSettings } from "../controllers/settingsController.js";

const router = Router();
router.use(requireAdmin);
router.get("/", getShopSettings);
router.put("/", requireAdminOnly, saveShopSettings);
export default router;
