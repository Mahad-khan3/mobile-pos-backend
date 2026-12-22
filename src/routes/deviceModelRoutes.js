import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { listDeviceModels, getDeviceModel, createDeviceModel, updateDeviceModel, deleteDeviceModel, listBrands } from "../controllers/deviceModelController.js";

const router = Router();
router.use(requireAdmin);
router.get("/", listDeviceModels);
router.get("/brands/list", listBrands);
router.get("/:id", getDeviceModel);
router.post("/", createDeviceModel);
router.put("/:id", updateDeviceModel);
router.delete("/:id", deleteDeviceModel);
export default router;
