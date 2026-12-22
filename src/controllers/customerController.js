import { z } from "zod";
import Sale from "../models/Sale.js";
import Customer from "../models/Customer.js";
import Device from "../models/Device.js";
import Return from "../models/Return.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import InventoryTransaction from "../models/InventoryTransaction.js";
import AuditLog from "../models/AuditLog.js";
import { asyncHandler, ApiError } from "../utils/http.js";
import { forRole } from "../middleware/auth.js";
import mongoose from "mongoose";

function rangeFromQuery(query){
  const period = String(query.period || "all");
  const now = new Date();
  let from = null; let to = null;
  if(period === "today"){ from = new Date(now); from.setHours(0,0,0,0); to = new Date(now); to.setHours(23,59,59,999); }
  else if(period === "week"){ to = new Date(now); to.setHours(23,59,59,999); from = new Date(now); from.setDate(from.getDate()-6); from.setHours(0,0,0,0); }
  else if(period === "month"){ from = new Date(now.getFullYear(), now.getMonth(), 1); to = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999); }
  else if(period === "year"){ from = new Date(now.getFullYear(),0,1); to = new Date(now.getFullYear(),11,31,23,59,59,999); }
  if(query.from){ const f=new Date(query.from); if(!Number.isNaN(f.getTime())){ f.setHours(0,0,0,0); from=f; } }
  if(query.to){ const t=new Date(query.to); if(!Number.isNaN(t.getTime())){ t.setHours(23,59,59,999); to=t; } }
  return { from, to };
}

function escapeRegex(s=""){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export const listCustomers = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const status = String(req.query.status || "all").trim();
  const { from, to } = rangeFromQuery(req.query);
  const match = {};
  if (q) {
    const rx = escapeRegex(q);
    match.$or = [
      { customerName: { $regex: rx, $options: "i" } },
      { customerPhone: { $regex: rx, $options: "i" } },
      { invoiceNo: { $regex: rx, $options: "i" } }
    ];
  }
  if (status === "returned") match.status = "returned";
  if (status === "active") match.status = { $ne: "returned" };
  if (from || to) match.createdAt = { ...(from?{$gte:from}:{}), ...(to?{$lte:to}:{}) };

  const rows = await Sale.find(match).sort({ createdAt: -1 }).limit(1000).lean();
  const map = new Map();
  for (const s of rows) {
    const key = s.customer ? String(s.customer) : `walkin:${String(s.customerPhone||"").trim().toLowerCase()}|${String(s.customerName||"").trim().toLowerCase()}`;
    const existing = map.get(key) || {
      _id: s.customer || key,
      key,
      customerId: s.customer || null,
      name: s.customerName || "Walk-in Customer",
      phone: s.customerPhone || "",
      totalSpent: 0,
      outstandingBalance: 0,
      totalPurchases: 0,
      returnedCount: 0,
      lastPurchaseDate: null,
      lastInvoiceNo: "",
      lastSaleId: String(s._id),
      lastStatus: s.status || "completed"
    };
    existing.totalPurchases += 1;
    if (s.status !== "returned") {
      existing.totalSpent += Number(s.total || 0);
      existing.outstandingBalance += Number(s.remainingAmount || 0);
    } else {
      existing.returnedCount += 1;
    }
    if (!existing.lastPurchaseDate || new Date(s.createdAt) > new Date(existing.lastPurchaseDate)) {
      existing.lastPurchaseDate = s.createdAt;
      existing.lastInvoiceNo = s.invoiceNo || "";
      existing.lastSaleId = String(s._id);
      existing.lastStatus = s.status || "completed";
      existing.name = s.customerName || existing.name;
      existing.phone = s.customerPhone || existing.phone;
    }
    map.set(key, existing);
  }
  const items = Array.from(map.values()).sort((a,b)=> new Date(b.lastPurchaseDate||0) - new Date(a.lastPurchaseDate||0));
  res.json(items);
});

export const getCustomer = asyncHandler(async (req, res) => {
  const id = String(req.params.id || "");
  let sales = [];
  if (mongoose.isValidObjectId(id)) {
    sales = await Sale.find({ customer: id }).sort({ createdAt: -1 }).limit(300).populate("items.device", "label brand model imei imei1");
    if (!sales.length) {
      const cust = await Customer.findById(id).lean();
      if (!cust) return res.status(404).json({ message: "Customer not found" });
      return res.json({ ...cust, sales: [], invoices: [], totalPurchases: 0, totalSpent: 0, outstandingBalance: 0 });
    }
  } else {
    // synthetic walk-in key not directly queryable; return empty
    return res.json({ _id: id, sales: [], invoices: [], totalPurchases: 0, totalSpent: 0, outstandingBalance: 0 });
  }
  const totalPurchases = sales.length;
  const totalSpent = sales.filter(s=>s.status!=="returned").reduce((n,s)=>n+Number(s.total||0),0);
  const outstandingBalance = sales.filter(s=>s.status!=="returned").reduce((n,s)=>n+Number(s.remainingAmount||0),0);
  const custDoc = await Customer.findById(id).lean();
  const base = custDoc || { _id: id, name: sales[0]?.customerName || "", phone: sales[0]?.customerPhone || "" };
  const visibleSales = forRole(sales, req);
  res.json({ ...base, totalPurchases, totalSpent, outstandingBalance, sales: visibleSales, invoices: visibleSales });
});

// Manual create/update/delete kept for backward compatibility (not used by new Customers UI)
const schema = z.object({
  name: z.string().min(1),
  phone: z.string().optional().default(""),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  outstandingBalance: z.coerce.number().optional().default(0)
});

export const createCustomer = asyncHandler(async (req, res) => {
  const payload = schema.parse(req.body);
  if (payload.phone) {
    const existing = await Customer.findOne({ phone: payload.phone });
    if (existing) throw new ApiError(400, "Customer with this phone number already exists");
  }
  const item = await Customer.create(payload);
  res.status(201).json(item);
});
export const updateCustomer = asyncHandler(async (req, res) => {
  const payload = schema.partial().parse(req.body);
  if (payload.phone) {
    const existing = await Customer.findOne({ phone: payload.phone, _id: { $ne: req.params.id } });
    if (existing) throw new ApiError(400, "Another customer already uses this phone number");
  }
  const item = await Customer.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "Customer not found");
  res.json(item);
});
export const deleteCustomer = asyncHandler(async (req, res) => {
  const item = await Customer.findByIdAndDelete(req.params.id);
  if (!item) throw new ApiError(404, "Customer not found");
  res.json({ message: "Customer deleted" });
});

export const deleteCustomerRecord = asyncHandler(async (req, res) => {
  const body = z.object({
    customerId: z.string().optional().nullable(),
    name: z.string().optional().default(""),
    phone: z.string().optional().default("")
  }).parse(req.body || {});
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    let match = null;
    if (body.customerId && mongoose.isValidObjectId(body.customerId)) match = { customer: body.customerId };
    else {
      const name = String(body.name || "").trim().toLowerCase();
      const phone = String(body.phone || "").trim().toLowerCase();
      match = { customer: null, customerName: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" }, customerPhone: { $regex: `^${phone.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } };
    }
    const sales = await Sale.find(match).session(session);
    if (!sales.length && !(body.customerId && mongoose.isValidObjectId(body.customerId))) {
      await session.abortTransaction();
      return res.json({ message: "No customer sales found" });
    }
    const saleIds = sales.map((s) => s._id);
    const activeSales = sales.filter((s) => s.status !== "returned");
    const deviceIds = activeSales.flatMap((s) => (s.items || []).map((i) => i.device).filter(Boolean));
    if (deviceIds.length) {
      await Device.updateMany({ _id: { $in: deviceIds }, saleId: { $in: saleIds }, status: "Sold" }, { $set: { status: "Available", soldAt: null, saleId: null } }, { session, ordered: true });
    }
    await Promise.all([
      Sale.deleteMany({ _id: { $in: saleIds } }).session(session),
      Return.deleteMany({ sale: { $in: saleIds } }).session(session),
      Invoice.deleteMany({ sale: { $in: saleIds } }).session(session),
      Payment.deleteMany({ sale: { $in: saleIds } }).session(session),
      InventoryTransaction.deleteMany({ sale: { $in: saleIds } }).session(session)
    ]);
    if (body.customerId && mongoose.isValidObjectId(body.customerId)) {
      await Customer.findByIdAndDelete(body.customerId).session(session);
    }
    const actor = req.session?.admin?.name || "Admin";
    await AuditLog.create([{ action: "customer_record.delete", entityType: "Customer", entityId: String(body.customerId || `${body.name}|${body.phone}`), actor, details: { salesDeleted: saleIds.length, name: body.name, phone: body.phone } }], { session, ordered: true });
    await session.commitTransaction();
    res.json({ message: "Customer record deleted", deletedSales: saleIds.length });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});
