import { Router } from "express";
import { login, me, logout, updateProfile, changePassword } from "../controllers/authController.js";
import { requireAdmin } from "../middleware/auth.js";

const router = Router();
router.post("/login", login);
router.post("/logout", requireAdmin, logout);
router.get("/me", requireAdmin, me);
router.put("/profile", requireAdmin, updateProfile);
router.put("/password", requireAdmin, changePassword);
export default router;
