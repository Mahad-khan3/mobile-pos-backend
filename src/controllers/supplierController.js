import { z } from "zod";
import Supplier from "../models/Supplier.js";
import Purchase from "../models/Purchase.js";
import SupplierPayment from "../models/SupplierPayment.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const schema = z.object({
  name: z.string().min(1),
  phone: z.string().optional().default(""),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional().default(""),
  company: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  outstandingBalance: z.coerce.number().optional().default(0)
});
const paymentSchema = z.object({
  supplier: z.string().min(1),
  amount: z.coerce.number().positive(),
  paymentDate: z.string().optional(),
  paymentMethod: z.string().optional().default("cash"),
  reference: z.string().optional().default(""),
  notes: z.string().optional().default("")
});

export const listSuppliers = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const filter = q ? { $or: [{ name: { $regex: q, $options: "i" } }, { phone: { $regex: q, $options: "i" } }, { company: { $regex: q, $options: "i" } }] } : {};
  res.json(await Supplier.find(filter).sort({ createdAt: -1 }).limit(500));
});
export const createSupplier = asyncHandler(async (req, res) => { res.status(201).json(await Supplier.create(schema.parse(req.body))); });
export const getSupplier = asyncHandler(async (req, res) => {
  const item = await Supplier.findById(req.params.id);
  if (!item) throw new ApiError(404, "Supplier not found");
  res.json(item);
});
export const updateSupplier = asyncHandler(async (req, res) => {
  const item = await Supplier.findByIdAndUpdate(req.params.id, schema.partial().parse(req.body), { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "Supplier not found");
  res.json(item);
});
export const deleteSupplier = asyncHandler(async (req, res) => {
  const item = await Supplier.findById(req.params.id);
  if (!item) throw new ApiError(404, "Supplier not found");
  await Promise.all([
    Purchase.deleteMany({ supplier: item._id }),
    SupplierPayment.deleteMany({ supplier: item._id })
  ]);
  await item.deleteOne();
  res.json({ message: "Supplier and related records deleted" });
});

function summarizeSupplier(s, purchases, payments) {
  const totalPurchaseAmount = purchases.reduce((a,p)=>a + Number(p.totalCost||0), 0);
  const purchasePaid = purchases.reduce((a,p)=>a + Number(p.amountPaid||0), 0);
  const separatePayments = payments.reduce((a,p)=>a + Number(p.amount||0), 0);
  const totalProductsPurchased = purchases.reduce((a,p)=>a + (Array.isArray(p.items) && p.items.length ? p.items.reduce((n,i)=>n+Number(i.quantity||1),0) : 1), 0);
  const balance = totalPurchaseAmount - purchasePaid - separatePayments; // + payable, - receivable
  return {
    _id: String(s._id),
    name: s.name,
    company: s.company || "",
    phone: s.phone || "",
    email: s.email || "",
    address: s.address || "",
    notes: s.notes || "",
    totalProductsPurchased,
    totalPurchaseAmount,
    purchasePaid,
    separatePayments,
    totalAmountPaid: purchasePaid + separatePayments,
    outstandingBalance: balance,
    payableBalance: balance > 0 ? balance : 0,
    receivableBalance: balance < 0 ? Math.abs(balance) : 0,
    status: balance > 0 ? "payable" : balance < 0 ? "receivable" : "settled",
    purchases: purchases.map((p) => ({
      ...p,
      _id: String(p._id),
      remaining: Number(p.totalCost||0) - Number(p.amountPaid||0)
    })),
    payments: payments.map((p) => ({ ...p, _id: String(p._id) }))
  };
}

export const getSupplierReport = asyncHandler(async (req, res) => {
  const [suppliers, purchases, payments] = await Promise.all([
    Supplier.find().sort({ name: 1 }).lean(),
    Purchase.find().sort({ purchaseDate: -1, createdAt: -1 }).lean(),
    SupplierPayment.find().sort({ paymentDate: -1, createdAt: -1 }).lean()
  ]);
  const pBy = new Map();
  const payBy = new Map();
  for (const p of purchases) {
    const key = p.supplier ? String(p.supplier) : null;
    if (!key) continue;
    if (!pBy.has(key)) pBy.set(key, []);
    pBy.get(key).push(p);
  }
  for (const p of payments) {
    const key = p.supplier ? String(p.supplier) : null;
    if (!key) continue;
    if (!payBy.has(key)) payBy.set(key, []);
    payBy.get(key).push(p);
  }
  const rows = suppliers.map((s) => summarizeSupplier(s, pBy.get(String(s._id)) || [], payBy.get(String(s._id)) || []));
  const totals = rows.reduce((a, r) => ({
    totalSuppliers: a.totalSuppliers + 1,
    totalPurchaseAmount: a.totalPurchaseAmount + r.totalPurchaseAmount,
    totalPaid: a.totalPaid + r.totalAmountPaid,
    totalOutstanding: a.totalOutstanding + r.payableBalance,
    totalReceivable: a.totalReceivable + r.receivableBalance,
    remainingPayableBalance: a.remainingPayableBalance + r.payableBalance
  }), { totalSuppliers: 0, totalPurchaseAmount: 0, totalPaid: 0, totalOutstanding: 0, totalReceivable: 0, remainingPayableBalance: 0 });
  res.json({ totals, suppliers: rows.sort((a,b)=> (b.payableBalance-a.payableBalance) || a.name.localeCompare(b.name)) });
});

export const getSupplierProfile = asyncHandler(async (req, res) => {
  const s = await Supplier.findById(req.params.id).lean();
  if (!s) throw new ApiError(404, "Supplier not found");
  const [purchases, payments] = await Promise.all([
    Purchase.find({ supplier: s._id }).sort({ purchaseDate: -1, createdAt: -1 }).lean(),
    SupplierPayment.find({ supplier: s._id }).sort({ paymentDate: -1, createdAt: -1 }).lean()
  ]);
  const summary = summarizeSupplier(s, purchases, payments);
  const tx = [
    ...purchases.map((p) => ({ _id: String(p._id), type: "purchase", date: p.purchaseDate || p.createdAt, description: p.items?.[0]?.description || p.notes || "Purchase", purchaseAmount: Number(p.totalCost||0), amountPaid: Number(p.amountPaid||0), balanceImpact: Number(p.totalCost||0)-Number(p.amountPaid||0), paymentMethod: p.paymentMethod || "-", reference: p.invoiceNumber || "-", notes: p.notes || "" })),
    ...payments.map((p) => ({ _id: String(p._id), type: "payment", date: p.paymentDate || p.createdAt, description: "Payment to supplier", purchaseAmount: 0, amountPaid: Number(p.amount||0), balanceImpact: -Number(p.amount||0), paymentMethod: p.paymentMethod || "-", reference: p.reference || "-", notes: p.notes || "" }))
  ].sort((a,b)=> new Date(b.date) - new Date(a.date));
  res.json({ supplier: summary, transactions: tx });
});

export const addSupplierPayment = asyncHandler(async (req, res) => {
  const data = paymentSchema.parse(req.body);
  const supplier = await Supplier.findById(data.supplier);
  if (!supplier) throw new ApiError(404, "Supplier not found");
  const payment = await SupplierPayment.create({
    ...data,
    supplierName: supplier.name,
    paymentDate: data.paymentDate || new Date()
  });
  supplier.outstandingBalance = Number(supplier.outstandingBalance || 0) - Number(data.amount || 0);
  await supplier.save();
  res.status(201).json(payment);
});

export const listSupplierPayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.supplier) filter.supplier = req.query.supplier;
  res.json(await SupplierPayment.find(filter).populate("supplier").sort({ paymentDate: -1, createdAt: -1 }).limit(1000));
});

export const deleteSupplierPayment = asyncHandler(async (req, res) => {
  const item = await SupplierPayment.findById(req.params.id);
  if (!item) throw new ApiError(404, "Payment not found");
  if (item.supplier) {
    await Supplier.findByIdAndUpdate(item.supplier, { $inc: { outstandingBalance: Number(item.amount || 0) } });
  }
  await item.deleteOne();
  res.json({ message: "Payment deleted" });
});
