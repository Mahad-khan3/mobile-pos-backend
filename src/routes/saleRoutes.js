import { Router } from "express";
import { requireAdmin, requireAdminOnly } from "../middleware/auth.js";
import { createSale, listSales, getSale, returnSale, deleteSale, listReturns, updateSalePayment, resetSalesData } from "../controllers/saleController.js";

const router = Router();
router.use(requireAdmin);
router.get("/", listSales);
router.get("/returns/history", requireAdminOnly, listReturns);
router.post("/", createSale);
router.post("/reset/all", requireAdminOnly, resetSalesData);
router.get("/:id", getSale);
router.put("/:id/payment", requireAdminOnly, updateSalePayment);
router.post("/:id/return", requireAdminOnly, returnSale);
router.delete("/:id", requireAdminOnly, deleteSale);
export default router;
