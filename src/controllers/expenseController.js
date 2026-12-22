import mongoose from "mongoose";
import { z } from "zod";
import Expense from "../models/Expense.js";
import SalaryPayment from "../models/SalaryPayment.js";
import AuditLog from "../models/AuditLog.js";
import { asyncHandler, ApiError } from "../utils/http.js";

function actor(req) { return req.session?.admin?.name || req.session?.admin?.email || "Admin"; }

export const EXPENSE_CATEGORIES = [
  "Electricity Bill",
  "Shop Rent",
  "UPS / Maintenance",
  "Internet Bill",
  "Employee Salary",
  "Salesman Salary",
  "Shop Maintenance",
  "Other Expenses"
];

const schema = z.object({
  title: z.string().min(1, "Expense title is required"),
  category: z.enum(EXPENSE_CATEGORIES, { errorMap: () => ({ message: "Invalid expense category" }) }),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  expenseDate: z.string().min(1, "Expense date is required"),
  paymentMethod: z.string().optional().default("cash"),
  notes: z.string().optional().default("")
});

function rangeFromQuery(query) {
  const now = new Date();
  const period = String(query.period || "all");
  let from = null; let to = null;
  if (period === "today") { from = new Date(now); from.setHours(0,0,0,0); to = new Date(now); to.setHours(23,59,59,999); }
  else if (period === "yesterday") { const d = new Date(now); d.setDate(d.getDate()-1); from = new Date(d); from.setHours(0,0,0,0); to = new Date(d); to.setHours(23,59,59,999); }
  else if (period === "week" || period === "last_7_days") { to = new Date(now); to.setHours(23,59,59,999); from = new Date(now); from.setDate(from.getDate()-6); from.setHours(0,0,0,0); }
  else if (period === "last_30_days") { to = new Date(now); to.setHours(23,59,59,999); from = new Date(now); from.setDate(from.getDate()-29); from.setHours(0,0,0,0); }
  else if (period === "month" || period === "this_month") { from = new Date(now.getFullYear(), now.getMonth(), 1); to = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999); }
  else if (period === "previous_month" || period === "last_month") { from = new Date(now.getFullYear(), now.getMonth()-1, 1); to = new Date(now.getFullYear(), now.getMonth(), 0, 23,59,59,999); }
  else if (period === "year" || period === "this_year") { from = new Date(now.getFullYear(), 0, 1); to = new Date(now.getFullYear(), 11, 31, 23,59,59,999); }
  else if (period === "previous_year" || period === "last_year") { from = new Date(now.getFullYear()-1, 0, 1); to = new Date(now.getFullYear()-1, 11, 31, 23,59,59,999); }
  if (query.from) { const f = new Date(query.from); if (!Number.isNaN(f.getTime())) { f.setHours(0,0,0,0); from = f; } }
  if (query.to) { const t = new Date(query.to); if (!Number.isNaN(t.getTime())) { t.setHours(23,59,59,999); to = t; } }
  if (query.month && query.year) { const m = Number(query.month)-1; const y = Number(query.year); if (m>=0 && y>2000) { from = new Date(y,m,1); to = new Date(y,m+1,0,23,59,59,999); } }
  return { from, to };
}

export const listExpenses = asyncHandler(async (req, res) => {
  const { from, to } = rangeFromQuery(req.query);
  const filter = {};
  if (from || to) filter.expenseDate = { ...(from?{$gte:from}:{}), ...(to?{$lte:to}:{}) };
  if (req.query.category) filter.category = String(req.query.category);
  const items = await Expense.find(filter).sort({ expenseDate: -1, createdAt: -1 }).limit(2000);
  res.json(items);
});

export const getExpenseSummary = asyncHandler(async (req, res) => {
  const { from, to } = rangeFromQuery(req.query);
  const match = {};
  if (from || to) match.expenseDate = { ...(from?{$gte:from}:{}), ...(to?{$lte:to}:{}) };
  const [byCategory, totals] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $group: { _id: "$category", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } }
    ]),
    Expense.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }
    ])
  ]);
  const total = totals[0]?.total || 0;
  const salary = byCategory.filter((c) => ["Employee Salary", "Salesman Salary", "Employee Salaries", "Salesman Salaries"].includes(c._id)).reduce((s, c) => s + Number(c.amount || 0), 0);
  res.json({ total, count: totals[0]?.count || 0, byCategory, salary, from, to });
});

export const createExpense = asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  const item = await Expense.create({ ...data, expenseDate: new Date(data.expenseDate), createdBy: actor(req) });
  await AuditLog.create({ action: "expense.create", entityType: "Expense", entityId: String(item._id), actor: actor(req), details: { title: item.title, category: item.category, amount: item.amount, expenseDate: item.expenseDate } });
  res.status(201).json(item);
});

export const updateExpense = asyncHandler(async (req, res) => {
  const existing = await Expense.findById(req.params.id);
  if (!existing) throw new ApiError(404, "Expense not found");
  if (existing.salaryPayment) throw new ApiError(400, "Salary-linked expense cannot be edited here. Edit/delete the salary payment instead.");
  const data = schema.partial().parse(req.body);
  const item = await Expense.findByIdAndUpdate(req.params.id, { ...data, ...(data.expenseDate ? { expenseDate: new Date(data.expenseDate) } : {}) }, { new: true, runValidators: true });
  await AuditLog.create({ action: "expense.update", entityType: "Expense", entityId: String(existing._id), actor: actor(req), details: { before: { title: existing.title, category: existing.category, amount: existing.amount }, after: { title: item.title, category: item.category, amount: item.amount } } });
  res.json(item);
});

export const deleteExpense = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const item = await Expense.findById(req.params.id).session(session);
    if (!item) throw new ApiError(404, "Expense not found");
    if (item.salaryPayment) await SalaryPayment.findByIdAndDelete(item.salaryPayment, { session });
    await item.deleteOne({ session });
    await AuditLog.create([{ action: "expense.delete", entityType: "Expense", entityId: String(item._id), actor: actor(req), details: { title: item.title, category: item.category, amount: item.amount, salaryLinked: !!item.salaryPayment } }], { session, ordered: true });
    await session.commitTransaction();
    res.json({ message: "Expense deleted" });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});
