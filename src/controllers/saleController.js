import mongoose from "mongoose";
import { z } from "zod";
import Sale from "../models/Sale.js";
import Device from "../models/Device.js";
import Customer from "../models/Customer.js";
import Return from "../models/Return.js";
import AuditLog from "../models/AuditLog.js";
import InventoryTransaction from "../models/InventoryTransaction.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import ShopSettings from "../models/ShopSettings.js";
import Salesman from "../models/Salesman.js";
import { asyncHandler, ApiError } from "../utils/http.js";
import { forRole, isAdminRequest } from "../middleware/auth.js";

const paymentSchema = z.object({
  method: z.enum(["cash", "bank_transfer", "online", "card", "mobile_wallet", "other", "jazzcash", "easypaisa"]),
  amount: z.coerce.number().min(0),
  bankName: z.string().optional().default(""),
  accountHolderName: z.string().optional().default(""),
  accountNumber: z.string().optional().default(""),
  accountCode: z.string().optional().default(""),
  branchName: z.string().optional().default(""),
  transactionReference: z.string().optional().default(""),
  note: z.string().optional().default("")
});

const saleSchema = z.object({
  customer: z.string().optional().nullable(),
  customerName: z.string().min(1, "Customer name is required"),
  customerPhone: z.string().min(1, "Customer phone is required"),
  salesmanId: z.string().min(1, "Salesman is required"),
  deviceIds: z.array(z.string().min(1)).min(1),
  items: z.array(z.object({
    deviceId: z.string().min(1),
    salePrice: z.coerce.number().min(0),
    visibleSpecs: z.array(z.string()).optional().default([])
  })).optional().default([]),
  discount: z.coerce.number().min(0).optional().default(0),
  tax: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z.enum(["cash", "bank_transfer", "online", "mixed", "card", "bank", "mobile_wallet", "credit", "partial", "jazzcash", "easypaisa", "other"]).optional().default("cash"),
  payments: z.array(paymentSchema).optional().default([]),
  amountPaid: z.coerce.number().min(0).optional().default(0),
  notes: z.string().optional().default(""),
  warranty: z.string().optional().default(""),
  minPriceOverride: z.boolean().optional().default(false),
  overrideReason: z.string().optional().default("")
});

function round2(n) { return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100; }

export const createSale = asyncHandler(async (req, res) => {
  const data = saleSchema.parse(req.body);
  const actor = req.session?.admin?.name || req.session?.admin?.email || "Admin";
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const devices = await Device.find({ _id: { $in: data.deviceIds } }).session(session);
    if (devices.length !== data.deviceIds.length) throw new ApiError(400, "One or more devices were not found");
    for (const d of devices) {
      if (d.status === "Sold") throw new ApiError(400, `${d.brand} ${d.model} (${d.imei1 || d._id}) is already sold`);
    }

    const byId = new Map(devices.map((d) => [String(d._id), d]));
    const lineInputs = data.items.length ? data.items : data.deviceIds.map((id) => ({ deviceId: id }));
    const items = lineInputs.map((inp) => {
      const d = byId.get(String(inp.deviceId));
      if (!d) throw new ApiError(400, "Invalid device in sale items");
      const purchasePrice = round2(d.purchasePrice || 0);
      const targetPrice = round2(d.actualSellingPrice || d.minimumSellingPrice || 0);
      const askingPrice = round2(d.askingPrice || d.displayPrice || d.sellingPrice || 0);
      const salePrice = round2(inp.salePrice != null ? inp.salePrice : askingPrice);
      if (salePrice < targetPrice && !data.minPriceOverride) {
        throw new ApiError(400, `Sale price for ${d.brand} ${d.model} is below target/actual selling price. Authorization override required.`);
      }
      if (salePrice < targetPrice && data.minPriceOverride && !isAdminRequest(req)) {
        throw new ApiError(403, "Only an admin can authorize a sale below the target price");
      }
      const additionalProfit = round2(salePrice - targetPrice);
      return {
        device: d._id,
        label: `${d.brand} ${d.model}${d.storage ? ` (${d.storage})` : ""}`,
        imei: d.imei1 || d.imei2 || "",
        brand: d.brand, model: d.model, modelNumber: d.modelNumber || "", storage: d.storage || "", ram: d.ram || "", color: d.color || "",
        batteryHealth: d.batteryHealth, ptaStatus: d.ptaStatus || "", condition: d.category || "",
        specs: {
          imei: d.imei1 || d.imei2 || "",
          serialNumber: d.serialNumber || "",
          modelNumber: d.modelNumber || "",
          storage: d.storage || "",
          ram: d.ram || "",
          color: d.color || "",
          batteryHealth: d.batteryHealth != null ? `${d.batteryHealth}%` : "",
          ptaStatus: d.ptaStatus || "",
          faceIdTouchId: d.faceIdTouchId || "",
          displayCondition: d.displayCondition || "",
          backGlassCondition: d.backGlassCondition || "",
          cameraCondition: d.cameraCondition || "",
          speakerCondition: d.speakerCondition || "",
          waterResistance: d.waterResistance || "",
          overallCondition: d.overallCondition || "",
          conditionNotes: d.conditionNotes || "",
          panelChanged: d.panelChanged || "",
          touchPanelCondition: d.touchPanelCondition || d.displayCondition || "",
          faceIdStatus: d.faceIdStatus || d.faceIdTouchId || "",
          touchIdStatus: d.touchIdStatus || d.faceIdTouchId || ""
        },
        visibleSpecs: Array.isArray(inp.visibleSpecs) ? inp.visibleSpecs : [],
        purchasePrice,
        minimumSellingPrice: targetPrice,
        askingPrice,
        salePrice,
        additionalProfit,
        profit: round2(salePrice - purchasePrice)
      };
    });

    const askingTotal = round2(items.reduce((s, i) => s + Number(i.askingPrice || 0), 0));
    const lineFinalTotal = round2(items.reduce((s, i) => s + i.salePrice, 0));
    const discount = round2(Math.max(0, askingTotal - lineFinalTotal));
    const tax = round2(Math.max(0, Number(data.tax || 0)));
    const subtotal = round2(askingTotal || lineFinalTotal);
    const total = round2(Math.max(0, lineFinalTotal + tax));
    const totalCost = round2(items.reduce((s, i) => s + i.purchasePrice, 0));
    const grossProfit = round2(lineFinalTotal - totalCost);
    const totalAdditionalProfit = round2(lineFinalTotal - items.reduce((s, i) => s + i.minimumSellingPrice, 0));

    const payments = (data.payments || []).filter((p) => Number(p.amount) > 0).map((p) => ({ ...p, amount: round2(p.amount) }));
    const paymentsTotal = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
    const amountPaid = round2(paymentsTotal > 0 ? paymentsTotal : (data.amountPaid > 0 ? data.amountPaid : (data.paymentMethod === "credit" ? 0 : total)));
    const normalizedPayments = payments.length ? payments : (amountPaid > 0 ? [{ method: data.paymentMethod === "bank" ? "bank_transfer" : (data.paymentMethod === "mixed" ? "cash" : (["cash","bank_transfer","online","card","mobile_wallet","other","jazzcash","easypaisa"].includes(data.paymentMethod) ? data.paymentMethod : "cash")), amount: amountPaid }] : []);
    const remainingAmount = round2(Math.max(0, total - amountPaid));
    const paymentStatus = remainingAmount <= 0 ? "paid" : amountPaid > 0 ? "partial" : "unpaid";
    const primaryMethod = normalizedPayments.length > 1 ? "mixed" : (normalizedPayments[0]?.method || data.paymentMethod || "cash");

    let customerId = data.customer || null;
    if (customerId) {
      const c = await Customer.findById(customerId).session(session);
      if (!c) throw new ApiError(400, "Selected customer not found");
      c.name = data.customerName;
      c.phone = data.customerPhone;
      c.totalSpent = round2(Number(c.totalSpent || 0) + total);
      c.outstandingBalance = round2(Number(c.outstandingBalance || 0) + remainingAmount);
      await c.save({ session });
    } else {
      const existing = await Customer.findOne({ phone: data.customerPhone, name: data.customerName }).session(session);
      if (existing) {
        existing.totalSpent = round2(Number(existing.totalSpent || 0) + total);
        existing.outstandingBalance = round2(Number(existing.outstandingBalance || 0) + remainingAmount);
        await existing.save({ session });
        customerId = existing._id;
      } else {
        const created = await Customer.create([{ name: data.customerName, phone: data.customerPhone, totalSpent: total, outstandingBalance: remainingAmount }], { session, ordered: true });
        customerId = created[0]._id;
      }
    }

    const salesmanDoc = await Salesman.findById(data.salesmanId).session(session);
    if (!salesmanDoc || salesmanDoc.active === false) throw new ApiError(400, "Select an active salesman");
    const salesmanName = salesmanDoc.name;
    const shop = await ShopSettings.findOne({ key: "default" }).session(session);
    const shopSnapshot = {
      shopName: shop?.shopName || "Mobile Shop POS",
      logoUrl: shop?.logoUrl || "",
      contactNumber: shop?.contactNumber || "",
      address: shop?.address || ""
    };
    const sale = await Sale.create([{
      ...data,
      customer: customerId,
      salesman: salesmanName,
      salesmanName,
      salesmanId: salesmanDoc._id,
      items,
      subtotal,
      discount,
      tax,
      totalCost,
      total,
      profit: grossProfit,
      additionalProfit: totalAdditionalProfit,
      paymentMethod: primaryMethod,
      payments: normalizedPayments,
      shopSnapshot,
      amountPaid,
      remainingAmount,
      paymentStatus,
      minPriceOverride: !!data.minPriceOverride,
      overrideReason: data.minPriceOverride ? (data.overrideReason || "Authorized override") : ""
    }], { session, ordered: true });

    await Device.updateMany(
      { _id: { $in: data.deviceIds } },
      { $set: { status: "Sold", soldAt: new Date(), saleId: sale[0]._id } }, { session, ordered: true });

    await Invoice.create([{
      invoiceNo: sale[0].invoiceNo,
      sale: sale[0]._id,
      customer: customerId,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      salesman: salesmanName,
      salesmanName,
      salesmanId: salesmanDoc._id,
      items,
      subtotal,
      discount,
      tax,
      total,
      amountPaid,
      remainingAmount,
      paymentStatus,
      paymentMethod: primaryMethod,
      shopSnapshot,
      status: "completed"
    }], { session, ordered: true });
    if (normalizedPayments.length) {
      await Payment.create(normalizedPayments.map((p) => ({
        type: "sale",
        sale: sale[0]._id,
        invoiceNo: sale[0].invoiceNo,
        method: p.method,
        amount: round2(p.amount),
        reference: p.transactionReference || "",
        details: p,
        createdBy: actor
      })), { session, ordered: true });
    }
    await AuditLog.create([{ action: "sale.create", entityType: "Sale", entityId: String(sale[0]._id), actor, details: { invoiceNo: sale[0].invoiceNo, total, totalCost, profit: grossProfit, discount, extraProfit: totalAdditionalProfit } }], { session, ordered: true });
    await InventoryTransaction.create(devices.map((d) => ({ type: "sale", device: d._id, sale: sale[0]._id, imei: d.imei1 || d.imei2 || "", fromStatus: d.status, toStatus: "Sold", actor, details: { invoiceNo: sale[0].invoiceNo } })), { session, ordered: true });

    await session.commitTransaction();
    const populated = await Sale.findById(sale[0]._id).populate("items.device").populate("customer");
    res.status(201).json(forRole(populated, req));
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

export const listSales = asyncHandler(async (req, res) => {
  const sales = await Sale.find().sort({ createdAt: -1 }).limit(500).populate("items.device").populate("customer");
  res.json(forRole(sales, req));
});

export const getSale = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id).populate("items.device").populate("customer");
  if (!sale) throw new ApiError(404, "Sale not found");
  res.json(forRole(sale, req));
});

export const deleteSale = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const sale = await Sale.findById(req.params.id).session(session);
    if (!sale) throw new ApiError(404, "Sale not found");
    const existingReturn = await Return.findOne({ sale: sale._id }).session(session);
    const wasReturned = !!existingReturn || sale.status === "returned";

    const deviceIds = sale.items.map((i) => i.device).filter(Boolean);
    if (!wasReturned) {
      const devices = await Device.find({ _id: { $in: deviceIds }, saleId: sale._id, status: "Sold" }).session(session);
      await Device.updateMany({ _id: { $in: deviceIds }, saleId: sale._id, status: "Sold" }, { $set: { status: "Available", soldAt: null, saleId: null } }, { session });
      if (sale.customer) {
        await Customer.findByIdAndUpdate(sale.customer, { $inc: { totalSpent: -Number(sale.total || 0), outstandingBalance: -Number(sale.remainingAmount || 0) } }, { session });
      }
      const actor = req.session?.admin?.name || "Admin";
      await AuditLog.create([{ action: "sale.delete", entityType: "Sale", entityId: String(sale._id), actor, details: { invoiceNo: sale.invoiceNo, total: sale.total, profit: sale.profit } }], { session, ordered: true });
      if (devices.length) {
        await InventoryTransaction.create(devices.map((d) => ({ type: "sale_delete", device: d._id, sale: sale._id, imei: d.imei1 || d.imei2 || "", fromStatus: "Sold", toStatus: "Available", actor, details: { invoiceNo: sale.invoiceNo, reason: "invoice deleted" } })), { session, ordered: true });
      }
    } else {
      // Returned sale: totals were already reversed at return time. Just remove records.
      const actor = req.session?.admin?.name || "Admin";
      await AuditLog.create([{ action: "sale.delete_returned", entityType: "Sale", entityId: String(sale._id), actor, details: { invoiceNo: sale.invoiceNo, total: sale.total } }], { session, ordered: true });
      await Return.deleteMany({ sale: sale._id }).session(session);
      await InventoryTransaction.deleteMany({ sale: sale._id }).session(session);
    }

    await Promise.all([
      Invoice.deleteMany({ sale: sale._id }).session(session),
      Payment.deleteMany({ sale: sale._id }).session(session),
      Sale.deleteOne({ _id: sale._id }).session(session)
    ]);

    await session.commitTransaction();
    res.json({ message: "Invoice deleted" });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

export const returnSale = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const reason = String(body.reason || "").trim();
  const restockStatus = String(body.restockStatus || "Returned");
  const refundMethod = String(body.refundMethod || "cash");
  const returnDate = body.returnDate ? new Date(body.returnDate) : new Date();
  const requestedDeduction = round2(Math.max(0, Number(body.deductionAmount || 0)));
  if (!reason) throw new ApiError(400, "Return reason is required");

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const sale = await Sale.findById(req.params.id).session(session);
    if (!sale) throw new ApiError(404, "Sale not found");
    if (sale.status === "returned") throw new ApiError(400, "Sale is already returned");
    const existingReturn = await Return.findOne({ sale: sale._id }).session(session);
    if (existingReturn) throw new ApiError(400, "This sale already has a return record");

    const originalSaleAmount = round2(Number(sale.total || 0));
    const originalAmountPaid = round2(Number(sale.amountPaid || 0));
    const maxRefund = round2(Math.min(originalSaleAmount, originalAmountPaid));
    const actualDeduction = round2(Math.min(requestedDeduction, maxRefund));
    const refundAmount = round2(Math.max(0, maxRefund - actualDeduction));

    const deviceIds = sale.items.map((i) => i.device).filter(Boolean);
    const allowed = ["Available", "Reserved", "Returned", "Inspection", "Damaged", "Not Sellable"];
    const normalized = restockStatus === "Available for Resale" ? "Available" : (restockStatus === "Returned / Inspection" ? "Returned" : restockStatus);
    const status = allowed.includes(normalized) ? normalized : "Returned";
    const devices = await Device.find({ _id: { $in: deviceIds }, saleId: sale._id }).session(session);
    await Device.updateMany({ _id: { $in: deviceIds }, saleId: sale._id }, { $set: { status, soldAt: null, saleId: null } }, { session, ordered: true });

    if (sale.customer) {
      const outstandingAdjustment = round2(Math.max(0, Number(sale.remainingAmount || 0)));
      await Customer.findByIdAndUpdate(sale.customer, { $inc: { totalSpent: -originalSaleAmount, outstandingBalance: -outstandingAdjustment } }, { session });
    }

    const originalCost = round2(Number(sale.totalCost || 0));
    const netCashRetained = round2(actualDeduction);
    const netProfitLoss = round2(netCashRetained - originalCost);
    const originalExtraProfit = round2(Number(sale.additionalProfit || 0));
    const originalProfit = round2(Number(sale.profit || 0));
    const originalActualProfit = round2(originalProfit - originalExtraProfit);

    const actor = req.session?.admin?.name || req.session?.admin?.email || "Admin";
    const ret = await Return.create([{
      sale: sale._id,
      invoiceNo: sale.invoiceNo,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      items: sale.items,
      originalSaleAmount,
      originalAmountPaid,
      deductionAmount: actualDeduction,
      refundAmount,
      netCashRetained,
      originalCost,
      originalProfit,
      originalActualProfit,
      originalExtraProfit,
      netProfitLoss,
      reason,
      notes: String(body.returnNotes || "").trim(),
      returnDate,
      refundMethod,
      restockStatus: normalized,
      status: "completed",
      createdBy: actor
    }], { session, ordered: true });

    sale.status = "returned";
    sale.returnRefNo = ret[0].returnRefNo;
    sale.returnedAt = new Date();
    sale.returnDate = returnDate;
    sale.returnReason = reason;
    sale.returnNotes = String(body.returnNotes || "").trim();
    sale.refundAmount = refundAmount;
    sale.deductionAmount = actualDeduction;
    sale.refundMethod = refundMethod;
    sale.refundStatus = refundAmount <= 0 ? (actualDeduction > 0 ? "deduction" : "none") : (actualDeduction > 0 ? "deduction" : (refundAmount >= originalAmountPaid ? "full" : "partial"));
    sale.returnedBy = actor;
    await sale.save({ session });

    await Invoice.updateMany({ sale: sale._id }, { $set: { status: "returned" } }, { session, ordered: true });
    if (refundAmount > 0) {
      await Payment.create([{ type: "refund", sale: sale._id, invoiceNo: sale.invoiceNo, returnRecord: ret[0]._id, method: refundMethod, amount: refundAmount, reference: ret[0].returnRefNo, details: { reason, deductionAmount: actualDeduction, originalSaleAmount, originalAmountPaid, originalCost, netCashRetained, netProfitLoss }, createdBy: actor }], { session, ordered: true });
    }
    await AuditLog.create([{ action: "sale.return", entityType: "Sale", entityId: String(sale._id), actor, details: { invoiceNo: sale.invoiceNo, returnRefNo: ret[0].returnRefNo, refundAmount, deductionAmount: actualDeduction, netCashRetained, originalCost, originalProfit, originalActualProfit, originalExtraProfit, netProfitLoss, originalSaleAmount, originalAmountPaid } }], { session, ordered: true });
    if (devices.length) {
      await InventoryTransaction.create(devices.map((d) => ({ type: "return", device: d._id, sale: sale._id, returnRecord: ret[0]._id, imei: d.imei1 || d.imei2 || "", fromStatus: d.status, toStatus: status, actor, details: { invoiceNo: sale.invoiceNo, returnRefNo: ret[0].returnRefNo, reason, deductionAmount: actualDeduction, refundAmount, originalCost } })), { session, ordered: true });
    }

    await session.commitTransaction();
    const populated = await Sale.findById(sale._id).populate("items.device").populate("customer");
    res.json({ sale: populated, returnRecord: ret[0] });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

export const listReturns = asyncHandler(async (req, res) => {
  const items = await Return.find().sort({ createdAt: -1 }).limit(500);
  res.json(items);
});

export const resetSalesData = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const actor = req.session?.admin?.name || "Admin";
    const soldDevices = await Device.find({ status: "Sold" }).session(session);
    if (soldDevices.length) {
      await Device.updateMany({ status: "Sold" }, { $set: { status: "Available", soldAt: null, saleId: null } }, { session });
      await InventoryTransaction.create(soldDevices.map((d) => ({ type: "manual", device: d._id, imei: d.imei1 || d.imei2 || "", fromStatus: "Sold", toStatus: "Available", actor, details: { reason: "sales reset" } })), { session, ordered: true });
    }
    await Promise.all([
      Sale.deleteMany({}).session(session),
      Return.deleteMany({}).session(session),
      Invoice.deleteMany({}).session(session),
      Payment.deleteMany({}).session(session),
      InventoryTransaction.deleteMany({ type: { $in: ["sale", "sale_delete", "return"] } }).session(session),
      Customer.updateMany({}, { $set: { totalSpent: 0, outstandingBalance: 0 } }).session(session)
    ]);
    await AuditLog.create([{ action: "sales.reset", entityType: "System", entityId: "sales", actor, details: { reset: true } }], { session, ordered: true });
    await session.commitTransaction();
    res.json({ message: "All sales data reset" });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

export const updateSalePayment = asyncHandler(async (req, res) => {
  const data = z.object({
    amount: z.coerce.number().min(0),
    method: z.enum(["cash", "bank_transfer", "online", "card", "mobile_wallet", "other", "jazzcash", "easypaisa"]).default("cash"),
    reference: z.string().optional().default("")
  }).parse(req.body || {});

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const sale = await Sale.findById(req.params.id).session(session);
    if (!sale) throw new ApiError(404, "Sale not found");
    if (sale.status === "returned") throw new ApiError(400, "Returned invoice payment cannot be updated");

    const oldRemaining = round2(sale.remainingAmount || 0);
    const oldPaid = round2(sale.amountPaid || 0);
    const newPaid = round2(data.amount);
    const delta = round2(newPaid - oldPaid);
    const remainingAmount = round2(Math.max(0, Number(sale.total || 0) - newPaid));
    const paymentStatus = remainingAmount <= 0 ? "paid" : newPaid > 0 ? "partial" : "unpaid";
    const actor = req.session?.admin?.name || req.session?.admin?.email || "Admin";

    sale.amountPaid = newPaid;
    sale.remainingAmount = remainingAmount;
    sale.paymentStatus = paymentStatus;
    if (delta !== 0) {
      sale.payments.push({ method: data.method, amount: Math.abs(delta), transactionReference: data.reference, note: delta > 0 ? "Additional payment" : "Payment correction" });
      await Payment.create([{ type: "adjustment", sale: sale._id, invoiceNo: sale.invoiceNo, method: data.method, amount: Math.abs(delta), reference: data.reference, details: { delta, previousPaid: oldPaid, newPaid }, createdBy: actor }], { session, ordered: true });
    }
    await sale.save({ session });

    await Invoice.updateMany({ sale: sale._id }, { $set: { amountPaid: newPaid, remainingAmount, paymentStatus } }, { session, ordered: true });
    if (sale.customer && delta !== 0) {
      await Customer.findByIdAndUpdate(sale.customer, { $inc: { outstandingBalance: round2(remainingAmount - oldRemaining) } }, { session });
    }
    await AuditLog.create([{ action: "sale.payment_update", entityType: "Sale", entityId: String(sale._id), actor, details: { invoiceNo: sale.invoiceNo, oldPaid, newPaid, delta, remainingAmount } }], { session, ordered: true });

    await session.commitTransaction();
    const populated = await Sale.findById(sale._id).populate("items.device").populate("customer");
    res.json(populated);
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});
