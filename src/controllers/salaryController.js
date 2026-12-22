import mongoose from "mongoose";
import { z } from "zod";
import SalaryProfile from "../models/SalaryProfile.js";
import SalaryPayment from "../models/SalaryPayment.js";
import Expense from "../models/Expense.js";
import Salesman from "../models/Salesman.js";
import AuditLog from "../models/AuditLog.js";
import { asyncHandler, ApiError } from "../utils/http.js";

function actor(req) { return req.session?.admin?.name || req.session?.admin?.email || "Admin"; }

const profileSchema = z.object({
  personType: z.enum(["employee", "salesman"]),
  name: z.string().min(1),
  roleTitle: z.string().optional().default(""),
  salesman: z.string().optional().nullable(),
  monthlySalary: z.coerce.number().min(0),
  active: z.boolean().optional().default(true),
  notes: z.string().optional().default("")
});
const paymentSchema = z.object({
  profile: z.string().min(1),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000),
  amount: z.coerce.number().positive(),
  paymentDate: z.string().min(1),
  paymentMethod: z.string().optional().default("cash"),
  notes: z.string().optional().default("")
});

export const listSalaryProfiles = asyncHandler(async (req, res) => {
  const items = await SalaryProfile.find().populate("salesman").sort({ active: -1, name: 1 }).lean();
  const payments = await SalaryPayment.find().sort({ paymentDate: -1 }).lean();
  const byProfile = new Map();
  for (const p of payments) {
    const k = String(p.profile);
    if (!byProfile.has(k)) byProfile.set(k, []);
    byProfile.get(k).push(p);
  }
  const now = new Date();
  const y = now.getFullYear(); const m = now.getMonth() + 1;
  const result = items.map((p) => {
    const pays = byProfile.get(String(p._id)) || [];
    const paidThisMonth = pays.some(x => Number(x.month)===m && Number(x.year)===y);
    const totalPaid = pays.reduce((s,x)=>s+Number(x.amount||0),0);
    return { ...p, paidThisMonth, totalPaid, paymentsCount: pays.length, lastPayment: pays[0] || null };
  });
  res.json(result);
});

export const createSalaryProfile = asyncHandler(async (req, res) => {
  const data = profileSchema.parse(req.body);
  let name = data.name;
  if (data.personType === "salesman" && data.salesman) {
    const sm = await Salesman.findById(data.salesman);
    if (sm) name = name || sm.name;
  }
  const item = await SalaryProfile.create({ ...data, name });
  await AuditLog.create({ action: "salary.profile.create", entityType: "SalaryProfile", entityId: String(item._id), actor: actor(req), details: { name: item.name, personType: item.personType, monthlySalary: item.monthlySalary } });
  res.status(201).json(item);
});

export const updateSalaryProfile = asyncHandler(async (req, res) => {
  const data = profileSchema.partial().parse(req.body);
  const item = await SalaryProfile.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "Salary profile not found");
  await AuditLog.create({ action: "salary.profile.update", entityType: "SalaryProfile", entityId: String(item._id), actor: actor(req), details: data });
  res.json(item);
});

export const deleteSalaryProfile = asyncHandler(async (req, res) => {
  const item = await SalaryProfile.findById(req.params.id);
  if (!item) throw new ApiError(404, "Salary profile not found");
  const pays = await SalaryPayment.find({ profile: item._id });
  for (const p of pays) { if (p.expense) await Expense.findByIdAndDelete(p.expense); }
  await SalaryPayment.deleteMany({ profile: item._id });
  await item.deleteOne();
  await AuditLog.create({ action: "salary.profile.delete", entityType: "SalaryProfile", entityId: String(item._id), actor: actor(req), details: { name: item.name, paymentsDeleted: pays.length } });
  res.json({ message: "Salary profile deleted" });
});

export const listSalaryPayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.profile) filter.profile = req.query.profile;
  if (req.query.year) filter.year = Number(req.query.year);
  if (req.query.month) filter.month = Number(req.query.month);
  const items = await SalaryPayment.find(filter).populate("profile").sort({ paymentDate: -1, createdAt: -1 }).limit(2000);
  res.json(items);
});

export const createSalaryPayment = asyncHandler(async (req, res) => {
  const data = paymentSchema.parse(req.body);
  const profile = await SalaryProfile.findById(data.profile).populate("salesman");
  if (!profile) throw new ApiError(404, "Salary profile not found");
  const exists = await SalaryPayment.findOne({ profile: profile._id, month: data.month, year: data.year });
  if (exists) throw new ApiError(400, "Salary for this person is already recorded for selected month/year.");

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const paymentDate = new Date(data.paymentDate);
    const expense = await Expense.create([{
      title: `Salary - ${profile.name} (${String(data.month).padStart(2,"0")}/${data.year})`,
      category: profile.personType === "salesman" ? "Salesman Salary" : "Employee Salary",
      amount: Number(data.amount),
      expenseDate: paymentDate,
      paymentMethod: data.paymentMethod || "cash",
      notes: data.notes || `Monthly salary payment for ${profile.name}`,
      createdBy: actor(req)
    }], { session, ordered: true });
    const payment = await SalaryPayment.create([{
      ...data,
      profile: profile._id,
      personType: profile.personType,
      personName: profile.name,
      salesman: profile.salesman?._id || profile.salesman || null,
      paymentDate,
      expense: expense[0]._id,
      createdBy: actor(req)
    }], { session, ordered: true });
    await Expense.findByIdAndUpdate(expense[0]._id, { salaryPayment: payment[0]._id }, { session });
    await AuditLog.create([{ action: "salary.payment.create", entityType: "SalaryPayment", entityId: String(payment[0]._id), actor: actor(req), details: { personName: profile.name, personType: profile.personType, month: data.month, year: data.year, amount: data.amount, expenseId: String(expense[0]._id) } }], { session, ordered: true });
    await session.commitTransaction();
    res.status(201).json(payment[0]);
  } catch (e) {
    await session.abortTransaction();
    if (e?.code === 11000) throw new ApiError(400, "Salary for this person is already recorded for selected month/year.");
    throw e;
  } finally {
    session.endSession();
  }
});

export const deleteSalaryPayment = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const item = await SalaryPayment.findById(req.params.id).session(session);
    if (!item) throw new ApiError(404, "Salary payment not found");
    if (item.expense) await Expense.findByIdAndDelete(item.expense, { session });
    await item.deleteOne({ session });
    await AuditLog.create([{ action: "salary.payment.delete", entityType: "SalaryPayment", entityId: String(item._id), actor: actor(req), details: { personName: item.personName, month: item.month, year: item.year, amount: item.amount } }], { session, ordered: true });
    await session.commitTransaction();
    res.json({ message: "Salary payment deleted" });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});
