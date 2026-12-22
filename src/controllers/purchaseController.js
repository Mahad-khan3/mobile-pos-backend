import { z } from "zod";
import Purchase from "../models/Purchase.js";
import Supplier from "../models/Supplier.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const schema = z.object({
  supplier: z.string().optional().nullable(),
  supplierName: z.string().optional().default(""),
  purchaseDate: z.string().optional(),
  items: z.array(z.object({ description: z.string().optional().default(""), cost: z.coerce.number().min(0).default(0), quantity: z.coerce.number().min(1).default(1), device: z.string().optional().nullable() })).optional().default([]),
  totalCost: z.coerce.number().min(0),
  amountPaid: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z.string().optional().default("cash"),
  notes: z.string().optional().default("")
});

export const listPurchases = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.supplier) filter.supplier = req.query.supplier;
  const items = await Purchase.find(filter).populate("supplier").sort({ purchaseDate: -1, createdAt: -1 }).limit(1000);
  res.json(items);
});

export const createPurchase = asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  let supplierName = data.supplierName;
  let supplierDoc = null;
  if (data.supplier) {
    supplierDoc = await Supplier.findById(data.supplier);
    if (supplierDoc) supplierName = supplierName || supplierDoc.name;
  }
  const totalCost = Number(data.totalCost || 0);
  const amountPaid = Number(data.amountPaid || 0);
  const outstanding = totalCost - amountPaid; // signed: + means we owe supplier, - means supplier owes us
  const item = await Purchase.create({
    ...data,
    supplierName,
    outstanding,
    purchaseDate: data.purchaseDate || new Date()
  });

  if (supplierDoc) {
    supplierDoc.outstandingBalance = Number(supplierDoc.outstandingBalance || 0) + outstanding;
    await supplierDoc.save();
  }

  res.status(201).json(item);
});

export const updatePurchase = asyncHandler(async (req, res) => {
  const existing = await Purchase.findById(req.params.id);
  if (!existing) throw new ApiError(404, "Purchase not found");
  const data = schema.partial().parse(req.body);
  const totalCost = Number(data.totalCost ?? existing.totalCost ?? 0);
  const amountPaid = Number(data.amountPaid ?? existing.amountPaid ?? 0);
  const nextOutstanding = totalCost - amountPaid;
  const prevOutstanding = Number((existing.outstanding ?? (Number(existing.totalCost||0)-Number(existing.amountPaid||0))) || 0);

  if (String(existing.supplier || "") !== String(data.supplier || existing.supplier || "")) {
    if (existing.supplier) {
      await Supplier.findByIdAndUpdate(existing.supplier, { $inc: { outstandingBalance: -prevOutstanding } });
    }
    if (data.supplier) {
      await Supplier.findByIdAndUpdate(data.supplier, { $inc: { outstandingBalance: nextOutstanding } });
    }
  } else if (existing.supplier) {
    const delta = nextOutstanding - prevOutstanding;
    if (delta !== 0) await Supplier.findByIdAndUpdate(existing.supplier, { $inc: { outstandingBalance: delta } });
  }

  let supplierName = data.supplierName ?? existing.supplierName;
  if (data.supplier) {
    const s = await Supplier.findById(data.supplier);
    if (s) supplierName = supplierName || s.name;
  }

  const item = await Purchase.findByIdAndUpdate(
    req.params.id,
    { ...data, supplierName, outstanding: nextOutstanding, purchaseDate: data.purchaseDate || existing.purchaseDate },
    { new: true, runValidators: true }
  );
  res.json(item);
});

export const deletePurchase = asyncHandler(async (req, res) => {
  const item = await Purchase.findById(req.params.id);
  if (!item) throw new ApiError(404, "Purchase not found");
  const outstanding = Number((item.outstanding ?? (Number(item.totalCost||0)-Number(item.amountPaid||0))) || 0);
  if (item.supplier && outstanding !== 0) {
    await Supplier.findByIdAndUpdate(item.supplier, { $inc: { outstandingBalance: -outstanding } });
  }
  await item.deleteOne();
  res.json({ message: "Purchase deleted" });
});
