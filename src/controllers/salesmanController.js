import { z } from "zod";
import mongoose from "mongoose";
import Salesman from "../models/Salesman.js";
import Sale from "../models/Sale.js";
import Device from "../models/Device.js";
import Customer from "../models/Customer.js";
import Return from "../models/Return.js";
import AuditLog from "../models/AuditLog.js";
import InventoryTransaction from "../models/InventoryTransaction.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const schema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(1, "Phone is required"),
  address: z.string().min(1, "Address is required"),
  active: z.boolean().optional()
});

function rangeFromQuery(query) {
  const period = String(query.period || "all");
  const now = new Date();
  let from = null; let to = null;
  if (period === "today") { from = new Date(now); from.setHours(0,0,0,0); to = new Date(now); to.setHours(23,59,59,999); }
  else if (period === "yesterday") { const y = new Date(now); y.setDate(y.getDate()-1); from = new Date(y); from.setHours(0,0,0,0); to = new Date(y); to.setHours(23,59,59,999); }
  else if (period === "week" || period === "last_7_days") { to = new Date(now); to.setHours(23,59,59,999); from = new Date(now); from.setDate(from.getDate()-6); from.setHours(0,0,0,0); }
  else if (period === "month") { from = new Date(now.getFullYear(), now.getMonth(), 1); to = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999); }
  else if (period === "last_month") { from = new Date(now.getFullYear(), now.getMonth()-1, 1); to = new Date(now.getFullYear(), now.getMonth(), 0, 23,59,59,999); }
  else if (period === "year") { from = new Date(now.getFullYear(),0,1); to = new Date(now.getFullYear(),11,31,23,59,59,999); }
  if (query.from) { const f = new Date(query.from); if (!Number.isNaN(f.getTime())) { f.setHours(0,0,0,0); from = f; } }
  if (query.to) { const t = new Date(query.to); if (!Number.isNaN(t.getTime())) { t.setHours(23,59,59,999); to = t; } }
  return { from, to };
}

export const listSalesmen = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const active = req.query.active;
  const filter = {};
  if (q) filter.$or = [{ name: { $regex: q, $options: "i" } }, { phone: { $regex: q, $options: "i" } }];
  if (active === "true") filter.active = true;
  if (active === "false") filter.active = false;
  const items = await Salesman.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json(items);
});

export const getSalesman = asyncHandler(async (req, res) => {
  const item = await Salesman.findById(req.params.id);
  if (!item) throw new ApiError(404, "Salesman not found");
  res.json(item);
});

export const createSalesman = asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  const item = await Salesman.create(data);
  res.status(201).json(item);
});

export const updateSalesman = asyncHandler(async (req, res) => {
  const data = schema.partial().parse(req.body);
  const item = await Salesman.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "Salesman not found");
  res.json(item);
});

export const deleteSalesman = asyncHandler(async (req, res) => {
  const item = await Salesman.findById(req.params.id);
  if (!item) throw new ApiError(404, "Salesman not found");
  await item.deleteOne(); // historical sales keep salesmanName snapshot
  res.json({ message: "Salesman deleted" });
});

export const getSalesmanReport = asyncHandler(async (req, res) => {
  const salesman = await Salesman.findById(req.params.id);
  if (!salesman) throw new ApiError(404, "Salesman not found");
  const { from, to } = rangeFromQuery(req.query);
  const base = { $or: [{ salesmanId: salesman._id }, { salesmanId: { $exists: false }, salesman: salesman.name }], status: { $ne: "returned" } };
  // Prefer salesmanId match; also include legacy records where salesmanId missing but name matches exactly.
  const match = { salesmanId: salesman._id, status: { $ne: "returned" } };
  // include legacy string-only records assigned to this salesman name but with no salesmanId
  const legacyMatch = { salesmanId: null, salesmanName: salesman.name, status: { $ne: "returned" } };
  const legacyMatch2 = { salesmanId: { $exists: false }, salesman: salesman.name, status: { $ne: "returned" } };

  const dateFilter = (from || to) ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {};
  const allMatch = { $or: [ { salesmanId: salesman._id }, { salesmanId: null, salesmanName: salesman.name }, { salesmanId: { $exists: false }, salesman: salesman.name } ] };

  const now = new Date();
  const todayStart = new Date(now); todayStart.setHours(0,0,0,0);
  const todayEnd = new Date(now); todayEnd.setHours(23,59,59,999);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999);

  const [sales, todayAgg, monthAgg, allAgg] = await Promise.all([
    Sale.find({ ...allMatch, ...dateFilter }).sort({ createdAt: -1 }).limit(1000),
    Sale.aggregate([{ $match: { ...allMatch, createdAt: { $gte: todayStart, $lte: todayEnd }, status: { $ne: "returned" } } }, { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 }, extraProfit: { $sum: { $ifNull: ["$additionalProfit", 0] } } } }]),
    Sale.aggregate([{ $match: { ...allMatch, createdAt: { $gte: monthStart, $lte: monthEnd }, status: { $ne: "returned" } } }, { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 }, extraProfit: { $sum: { $ifNull: ["$additionalProfit", 0] } } } }]),
    Sale.aggregate([{ $match: { ...allMatch, status: { $ne: "returned" } } }, { $group: { _id: null, totalSalesRevenue: { $sum: "$total" }, totalExtraProfit: { $sum: { $ifNull: ["$additionalProfit", 0] } }, totalDiscounts: { $sum: { $ifNull: ["$discount", 0] } }, orders: { $sum: 1 }, devicesSold: { $sum: { $size: { $ifNull: ["$items", []] } } } } }])
  ]);

  // sales history returned ones included in list but not in totals
  const history = await Sale.find({ ...allMatch, ...dateFilter }).sort({ createdAt: -1 }).limit(1000).lean();
  const filteredAgg = await Sale.aggregate([{ $match: { ...allMatch, ...dateFilter, status: { $ne: "returned" } } }, { $group: { _id: null, totalSalesRevenue: { $sum: "$total" }, totalExtraProfit: { $sum: { $ifNull: ["$additionalProfit", 0] } }, totalDiscounts: { $sum: { $ifNull: ["$discount", 0] } }, orders: { $sum: 1 }, devicesSold: { $sum: { $size: { $ifNull: ["$items", []] } } } } }]);

  const totals = allAgg[0] || { totalSalesRevenue: 0, totalExtraProfit: 0, totalDiscounts: 0, orders: 0, devicesSold: 0 };
  const filtered = filteredAgg[0] || { totalSalesRevenue: 0, totalExtraProfit: 0, totalDiscounts: 0, orders: 0, devicesSold: 0 };
  res.json({
    salesman,
    stats: {
      totalDevicesSold: totals.devicesSold || 0,
      totalSalesRevenue: totals.totalSalesRevenue || 0,
      totalExtraProfit: totals.totalExtraProfit || 0,
      totalDiscounts: totals.totalDiscounts || 0,
      totalOrders: totals.orders || 0,
      todaySales: todayAgg[0]?.total || 0,
      todayOrders: todayAgg[0]?.count || 0,
      monthlySales: monthAgg[0]?.total || 0,
      monthlyOrders: monthAgg[0]?.count || 0,
      filteredDevicesSold: filtered.devicesSold || 0,
      filteredSalesRevenue: filtered.totalSalesRevenue || 0,
      filteredExtraProfit: filtered.totalExtraProfit || 0,
      filteredDiscounts: filtered.totalDiscounts || 0,
      filteredOrders: filtered.orders || 0
    },
    sales: history
  });
});

export const deleteSalesmanSales = asyncHandler(async (req, res) => {
  const salesman = await Salesman.findById(req.params.id);
  if (!salesman) throw new ApiError(404, "Salesman not found");
  const match = { $or: [ { salesmanId: salesman._id }, { salesmanId: null, salesmanName: salesman.name }, { salesmanId: { $exists: false }, salesman: salesman.name } ] };

  const session = await mongoose.startSession();
  let deletedCount = 0;
  try {
    await session.withTransaction(async () => {
      const sales = await Sale.find(match).session(session);
      for (const sale of sales) {
        const isReturned = sale.status === "returned";
        const deviceIds = (sale.items || []).map((i) => i.device).filter(Boolean);
        if (!isReturned && deviceIds.length) {
          await Device.updateMany({ _id: { $in: deviceIds } }, { $set: { status: "Available", saleId: null, soldDate: null, actualSalePrice: null } }, { session, ordered: true });
          const ret = await InventoryTransaction.updateMany({ sale: sale._id, type: "sale" }, { $set: { status: "reversed", reversedAt: new Date(), reversedBy: req.session?.admin?.name || "Admin" } }, { session });
          if (!ret.modifiedCount) {
            const txDocs = deviceIds.map((deviceId) => ({ device: deviceId, type: "reversal", quantity: 1, note: `Sale ${sale.invoiceNo} deleted (salesman cleanup) - restored to available`, sale: sale._id, createdBy: req.session?.admin?.name || req.session?.admin?.email || "Admin", status: "active" }));
            if (txDocs.length) await InventoryTransaction.insertMany(txDocs, { session });
          }
        }
        if (!isReturned) {
          const saleTotal = Number(sale.total || 0);
          if (sale.customer) {
            const c = await Customer.findById(sale.customer).session(session);
            if (c) {
              c.totalSpent = Math.max(0, Number(c.totalSpent || 0) - saleTotal);
              c.outstandingBalance = Math.max(0, Number(c.outstandingBalance || 0) - Math.max(0, saleTotal - Number(sale.amountPaid || 0)));
              await c.save({ session });
            }
          } else if (sale.customerPhone || sale.customerName) {
            const c = await Customer.findOne({ $or: [{ phone: sale.customerPhone || "__none__" }, { name: sale.customerName || "__none__" }] }).session(session);
            if (c) {
              c.totalSpent = Math.max(0, Number(c.totalSpent || 0) - saleTotal);
              c.outstandingBalance = Math.max(0, Number(c.outstandingBalance || 0) - Math.max(0, saleTotal - Number(sale.amountPaid || 0)));
              await c.save({ session });
            }
          }
        }
        await Return.deleteMany({ sale: sale._id }).session(session);
        await Payment.deleteMany({ sale: sale._id }).session(session);
        await Invoice.deleteMany({ sale: sale._id }).session(session);
        await InventoryTransaction.deleteMany({ sale: sale._id }).session(session);
        await Sale.deleteOne({ _id: sale._id }).session(session);
        deletedCount += 1;
      }
      await AuditLog.create([{ action: "salesman_sales_deleted", entityType: "salesman", entityId: salesman._id, user: req.session?.admin?.name || req.session?.admin?.email || "Admin", role: req.session?.admin?.role || "admin", before: { salesman: salesman.name }, after: { deletedSales: deletedCount } }], { session, ordered: true });
    });
  } finally {
    session.endSession();
  }

  res.json({ message: `Deleted ${deletedCount} sales for salesman`, deletedSales: deletedCount });
});
