import { Router } from "express";
import { requireAdmin, requireAdminOnly } from "../middleware/auth.js";
import { listDevices, getDevice, createDevice, updateDevice, deleteDevice, checkImei, identifyDevice } from "../controllers/deviceController.js";

const router = Router();
router.use(requireAdmin);
router.get("/", listDevices);
router.get("/check-imei", checkImei);
router.post("/identify", identifyDevice);
router.get("/:id", getDevice);
router.post("/", requireAdminOnly, createDevice);
router.put("/:id", requireAdminOnly, updateDevice);
router.delete("/:id", requireAdminOnly, deleteDevice);
export default router;
