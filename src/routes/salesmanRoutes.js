import { Router } from "express";
import { requireAdmin, requireAdminOnly } from "../middleware/auth.js";
import { listSalesmen, getSalesman, createSalesman, updateSalesman, deleteSalesman, getSalesmanReport, deleteSalesmanSales } from "../controllers/salesmanController.js";

const router = Router();
router.use(requireAdmin);
router.get("/", listSalesmen);
router.get("/:id/report", requireAdminOnly, getSalesmanReport);
router.delete("/:id/sales", requireAdminOnly, deleteSalesmanSales);
router.get("/:id", requireAdminOnly, getSalesman);
router.post("/", requireAdminOnly, createSalesman);
router.put("/:id", requireAdminOnly, updateSalesman);
router.delete("/:id", requireAdminOnly, deleteSalesman);
export default router;
