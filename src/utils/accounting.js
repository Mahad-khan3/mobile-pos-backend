import { asyncHandler } from "../utils/http.js";
import Device from "../models/Device.js";
import Sale from "../models/Sale.js";
import Repair from "../models/Repair.js";
import Return from "../models/Return.js";
import Expense from "../models/Expense.js";

export function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function endOfDay(d = new Date()) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
export function round2(n) { return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100; }
export const MONTHLY_EXPENSE_CATEGORIES = ["Electricity Bill", "Shop Rent", "Internet Bill", "Employee Salary", "Salesman Salary", "Employee Salaries", "Salesman Salaries"];
function dateKey(d) {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
function inRange(d, from, to) {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return false;
  return (!from || x >= from) && (!to || x <= to);
}
function matchQuery(field, from, to) {
  if (!from && !to) return {};
  return { [field]: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
}

export function returnedSaleKeySet(returns = []) {
  const keys = new Set();
  for (const r of returns) {
    const saleId = r.sale && typeof r.sale === "object" ? r.sale._id : r.sale;
    if (saleId) keys.add(`sale:${String(saleId)}`);
    if (r.invoiceNo) keys.add(`inv:${String(r.invoiceNo)}`);
  }
  return keys;
}

export function isReturnedInRangeSale(sale, keys) {
  if (!sale || sale.status !== "returned") return false;
  return Boolean((sale._id && keys.has(`sale:${String(sale._id)}`)) || (sale.invoiceNo && keys.has(`inv:${String(sale.invoiceNo)}`)));
}

export function filterExpensesForSummary(expenses = [], excludeMonthlyCategories = false) {
  return expenses.filter((e) => !excludeMonthlyCategories || !MONTHLY_EXPENSE_CATEGORIES.includes(String(e.category)));
}

export function resolveRange(query = {}) {
  const period = String(query.period || "today");
  const now = new Date();
  let from = startOfDay(now);
  let to = endOfDay(now);
  let label = "Today";

  if (period === "today") {
    from = startOfDay(now); label = "Today";
  } else if (period === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    from = startOfDay(y); to = endOfDay(y); label = "Yesterday";
  } else if (period === "previous_day") {
    const d = new Date(now); d.setDate(d.getDate() - 2);
    from = startOfDay(d); to = endOfDay(d); label = "Previous Day";
  } else if (period === "last_7_days") {
    from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)); label = "Last 7 Days";
  } else if (period === "last_30_days") {
    from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)); label = "Last 30 Days";
  } else if (period === "this_month") {
    from = new Date(now.getFullYear(), now.getMonth(), 1); to = endOfDay(now); label = "This Month";
  } else if (period === "last_month") {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    to = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)); label = "Last Month";
  } else if (period === "last_year") {
    from = new Date(now.getFullYear() - 1, 0, 1); to = endOfDay(new Date(now.getFullYear() - 1, 11, 31)); label = "Last Year";
  } else if (period === "custom") {
    const f = query.from ? new Date(query.from) : now;
    const t = query.to ? new Date(query.to) : f;
    from = Number.isNaN(f.getTime()) ? startOfDay(now) : startOfDay(f);
    to = Number.isNaN(t.getTime()) ? endOfDay(from) : endOfDay(t);
    label = "Custom Range";
  }
  return { from, to, period, label };
}

export function rangeFromQuery(query = {}) {
  const resolved = resolveRange(query);
  const period = String(query.period || "today");
  if (period === "week") return { ...resolved, period: "week", label: "Last 7 Days" };
  if (period === "month" || period === "this_month") {
    const now = new Date();
    const year = Number(query.year || now.getFullYear());
    const month = Number(query.month || now.getMonth() + 1);
    if (Number.isInteger(year) && year > 2000 && Number.isInteger(month) && month >= 1 && month <= 12) {
      return { from: new Date(year, month - 1, 1), to: endOfDay(new Date(year, month, 0)), period, label: new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" }) };
    }
    return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now), period, label: "This Month" };
  }
  if (period === "previous_month") return { ...resolveRange({ period: "last_month" }), period, label: "Previous Month" };
  if (period === "year" || period === "this_year") {
    const now = new Date(); const year = Number(query.year || now.getFullYear());
    return { from: new Date(year, 0, 1), to: endOfDay(new Date(year, 11, 31)), period, label: String(year) };
  }
  if (period === "previous_year") return { ...resolveRange({ period: "last_year" }), period, label: "Previous Year" };
  if (period === "all") return { from: null, to: null, period, label: "All Time" };
  return resolved;
}

export async function loadAccountingData({ from, to, includeStock = true }) {
  const fields = "invoiceNo createdAt customerName customerPhone salesmanName salesman salesmanId items subtotal discount tax total totalCost profit additionalProfit status returnRefNo returnDate returnedAt refundAmount deductionAmount";
  const returnFields = "returnRefNo sale invoiceNo customerName returnDate createdAt originalSaleAmount originalAmountPaid refundAmount deductionAmount originalCost originalProfit originalActualProfit originalExtraProfit reason restockStatus status items";

  const [salesRaw, returnsRaw, expensesRaw, repairsRaw, stockAgg, typeAgg, ptaAgg] = await Promise.all([
    Sale.find(matchQuery("createdAt", from, to)).select(fields).sort({ createdAt: -1 }).lean(),
    Return.find(matchQuery("returnDate", from, to)).select(returnFields).sort({ returnDate: -1, createdAt: -1 }).lean(),
    Expense.find(matchQuery("expenseDate", from, to)).sort({ expenseDate: -1, createdAt: -1 }).lean(),
    Repair.find(matchQuery("createdAt", from, to)).sort({ createdAt: -1 }).lean(),
    includeStock ? Device.countDocuments({ status: "Available" }) : Promise.resolve(0),
    includeStock ? Device.aggregate([{ $match: { status: "Available" } }, { $group: { _id: { $ifNull: ["$phoneType", "Unknown"] }, count: { $sum: 1 } } }]) : Promise.resolve([]),
    includeStock ? Device.aggregate([{ $match: { status: "Available" } }, { $group: { _id: { $toLower: { $ifNull: ["$ptaStatus", "unknown"] } }, count: { $sum: 1 } } }]) : Promise.resolve([])
  ]);

  const sales = salesRaw.map((s) => ({
    ...s,
    grossProfit: round2(s.profit),
    actualGrossProfit: round2(Number(s.profit || 0) - Number(s.additionalProfit || 0))
  }));
  const returns = returnsRaw.map((r) => {
    const originalProfit = round2(Number(r.originalProfit || (r.items || []).reduce((sum, item) => sum + Number(item.profit || 0), 0)));
    const originalExtraProfit = round2(Number(r.originalExtraProfit || (r.items || []).reduce((sum, item) => sum + Number(item.additionalProfit || 0), 0)));
    const originalActualProfit = round2(originalProfit - originalExtraProfit);
    return {
      ...r,
      originalProfit,
      originalActualProfit,
      originalExtraProfit,
      retainedAmount: round2(Number(r.deductionAmount || 0))
    };
  });
  const repairCount = repairsRaw.length;
  const repairRevenue = round2(repairsRaw.reduce((sum, r) => sum + Number(r.total || 0), 0));
  const byType = Object.fromEntries(typeAgg.map((r) => [String(r._id), r.count]));
  const byPta = Object.fromEntries(ptaAgg.map((r) => [String(r._id), r.count]));
  const stock = {
    totalDevices: stockAgg,
    availableIphones: byType["iPhone"] || 0,
    availableAndroid: (byType["Android"] || 0) + (byType["Samsung"] || 0) + (byType["Google Pixel"] || 0),
    ptaApproved: byPta["pta approved"] || 0,
    nonPta: (byPta["non-pta"] || 0) + (byPta["non pta"] || 0) + (byPta["not approved"] || 0)
  };
  return { sales, returns, expenses: expensesRaw, repairCount, repairRevenue, stock };
}

export function summarizeAccounting(data, { includeExpenses = true, excludeMonthlyCategories = false } = {}) {
  const sales = data.sales || [];
  const returns = data.returns || [];
  const keys = returnedSaleKeySet(returns);
  const returnedSales = sales.filter((s) => isReturnedInRangeSale(s, keys));
  const activeSales = sales.filter((s) => !isReturnedInRangeSale(s, keys));
  const completedRevenue = round2(activeSales.reduce((sum, s) => sum + Number(s.total || 0), 0));
  const reversedRevenue = round2(returnedSales.reduce((sum, s) => sum + Number(s.total || 0), 0));
  const completedSalesGrossProfit = round2(activeSales.reduce((sum, s) => sum + Number(s.profit || 0), 0));
  const completedActualProfit = round2(activeSales.reduce((sum, s) => sum + Number(s.actualGrossProfit || 0), 0));
  const completedExtraProfit = round2(activeSales.reduce((sum, s) => sum + Number(s.additionalProfit || 0), 0));
  const reversedProfit = round2(returns.reduce((sum, r) => sum + Number(r.originalProfit || 0), 0));
  const reversedActualProfit = round2(returns.reduce((sum, r) => sum + Number(r.originalActualProfit || 0), 0));
  const reversedExtraProfit = round2(returns.reduce((sum, r) => sum + Number(r.originalExtraProfit || 0), 0));
  const retainedAmount = round2(returns.reduce((sum, r) => sum + Number(r.retainedAmount || 0), 0));
  const returnedDevices = returns.reduce((sum, r) => sum + (Array.isArray(r.items) && r.items.length ? r.items.length : Number(r.itemCount || 1)), 0);
  const adjustedActualProfit = completedActualProfit;
  const adjustedExtraProfit = completedExtraProfit;
  const adjustedGrossProfit = round2(completedSalesGrossProfit + retainedAmount);
  const expenses = includeExpenses ? filterExpensesForSummary(data.expenses || [], excludeMonthlyCategories) : [];
  const totalExpenses = round2(expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));
  const netProfit = round2(adjustedGrossProfit - totalExpenses);
  const soldDevices = activeSales.reduce((sum, s) => sum + (Array.isArray(s.items) ? s.items.length : 0), 0);

  return {
    totalSales: completedRevenue,
    completedSalesRevenue: completedRevenue,
    reversedSalesRevenue: reversedRevenue,
    soldDevices,
    totalOrders: activeSales.length,
    actualGrossProfit: adjustedActualProfit,
    totalExtraProfit: adjustedExtraProfit,
    totalGrossProfit: adjustedGrossProfit,
    completedSalesGrossProfit,
    grossProfitBeforeReturns: completedSalesGrossProfit,
    originalProfitReversed: reversedProfit,
    originalActualProfitReversed: reversedActualProfit,
    originalExtraProfitReversed: reversedExtraProfit,
    returnCount: returns.length,
    returnedDevices,
    retainedAmount,
    returnRetainedProfit: retainedAmount,
    returnRecoveryProfit: retainedAmount,
    adjustedGrossProfit,
    totalExpenses,
    includedExpenses: expenses,
    netProfit
  };
}

export function expenseBreakdown(expenses) {
  const map = new Map();
  for (const e of expenses) map.set(String(e.category || "Other Expenses"), round2((map.get(String(e.category || "Other Expenses")) || 0) + Number(e.amount || 0)));
  return Array.from(map.entries()).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

export const getFinancialSnapshot = asyncHandler(async (req, res) => {
  const range = rangeFromQuery(req.query);
  const data = await loadAccountingData({ from: range.from, to: range.to });
  const summary = summarizeAccounting(data, { excludeMonthlyCategories: range.period === "today" });
  res.json({ range, stats: { ...data.stock, repairCount: data.repairCount, repairRevenue: data.repairRevenue, ...summary } });
});

