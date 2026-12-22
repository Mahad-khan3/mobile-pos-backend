import { asyncHandler } from "../utils/http.js";
import Purchase from "../models/Purchase.js";
import Device from "../models/Device.js";
import { expenseBreakdown, filterExpensesForSummary, isReturnedInRangeSale, loadAccountingData, rangeFromQuery, returnedSaleKeySet, round2, summarizeAccounting } from "../utils/accounting.js";

function inMonth(d, year, month) {
  const x = new Date(d);
  return x.getFullYear() === year && x.getMonth() === month;
}
function dateKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
function shortMonth(year, month) {
  return new Date(year, month, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

export const getReportSummary = asyncHandler(async (req, res) => {
  const range = rangeFromQuery(req.query);
  const requestedYear = Number(req.query.year || (range.from ? range.from.getFullYear() : new Date().getFullYear()));
  const year = Number.isFinite(requestedYear) && requestedYear > 2000 ? requestedYear : new Date().getFullYear();
  const yearRange = { from: new Date(year, 0, 1), to: new Date(year, 11, 31, 23, 59, 59, 999) };

  const [data, yearData, purchases, devices] = await Promise.all([
    loadAccountingData({ from: range.from, to: range.to, includeStock: false }),
    loadAccountingData({ from: yearRange.from, to: yearRange.to, includeStock: false }),
    Purchase.find({ purchaseDate: { $gte: yearRange.from, $lte: yearRange.to } }).sort({ purchaseDate: -1 }).lean(),
    Device.find({ createdAt: { $gte: yearRange.from, $lte: yearRange.to } }).select("createdAt").lean()
  ]);

  const totals = summarizeAccounting(data, { excludeMonthlyCategories: range.period === "today" });
  const yearTotals = summarizeAccounting(yearData);
  const keys = returnedSaleKeySet(data.returns);
  const exp = expenseBreakdown(totals.includedExpenses);
  const expenseTotal = totals.totalExpenses;
  const activeSales = data.sales.filter((s) => !isReturnedInRangeSale(s, keys));
  const purchaseCost = round2(activeSales.reduce((sum, s) => sum + Number(s.totalCost || 0), 0));
  const totalPurchaseAmount = round2(purchases.filter((p) => (!range.from || new Date(p.purchaseDate) >= range.from) && (!range.to || new Date(p.purchaseDate) <= range.to)).reduce((sum, p) => sum + Number(p.totalCost || 0), 0));

  const dailyMap = new Map();
  for (const s of data.sales) {
    if (isReturnedInRangeSale(s, keys)) continue;
    const key = dateKey(s.createdAt);
    const row = dailyMap.get(key) || { date: key, revenue: 0, profit: 0, actualGrossProfit: 0, extraProfit: 0, orders: 0, devices: 0, refunds: 0, retained: 0, expenses: 0, originalProfitReversed: 0, adjustedGrossProfit: 0 };
    row.profit = round2(row.profit + Number(s.profit || 0));
    row.actualGrossProfit = round2(row.actualGrossProfit + Number(s.actualGrossProfit || 0));
    row.extraProfit = round2(row.extraProfit + Number(s.additionalProfit || 0));
    row.revenue = round2(row.revenue + Number(s.total || 0));
    row.orders += 1;
    row.devices += (Array.isArray(s.items) ? s.items.length : 0);
    dailyMap.set(key, row);
  }
  for (const r of data.returns) {
    const key = dateKey(r.returnDate || r.createdAt);
    const row = dailyMap.get(key) || { date: key, revenue: 0, profit: 0, actualGrossProfit: 0, extraProfit: 0, orders: 0, devices: 0, refunds: 0, retained: 0, expenses: 0, originalProfitReversed: 0, adjustedGrossProfit: 0 };
    row.refunds = round2(row.refunds + Number(r.refundAmount || 0));
    row.retained = round2(row.retainedAmount || 0);
    row.originalProfitReversed = round2(row.originalProfitReversed + Number(r.originalProfit || 0));
    row.devices += (Array.isArray(r.items) ? r.items.length : Number(r.itemCount || 1));
    dailyMap.set(key, row);
  }
  for (const e of filterExpensesForSummary(data.expenses, range.period === "today")) {
    const key = dateKey(e.expenseDate || e.createdAt);
    const row = dailyMap.get(key) || { date: key, revenue: 0, profit: 0, actualGrossProfit: 0, extraProfit: 0, orders: 0, devices: 0, refunds: 0, retained: 0, expenses: 0, originalProfitReversed: 0, adjustedGrossProfit: 0 };
    row.expenses = round2(row.expenses + Number(e.amount || 0));
    dailyMap.set(key, row);
  }
  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({
    ...r,
    adjustedGrossProfit: round2(r.profit + r.retained),
    netProfit: round2(r.profit + r.retained - r.expenses)
  }));

  const monthly = [];
  for (let m = 0; m < 12; m++) {
    const monthSales = yearData.sales.filter((s) => inMonth(s.createdAt, year, m));
    const monthReturns = yearData.returns.filter((r) => inMonth(r.returnDate || r.createdAt, year, m));
    const monthExpenses = yearData.expenses.filter((e) => inMonth(e.expenseDate || e.createdAt, year, m));
    const monthSummary = summarizeAccounting({ sales: monthSales, returns: monthReturns, expenses: monthExpenses });
    const monthKeys = returnedSaleKeySet(monthReturns);
    const monthActiveSales = monthSales.filter((s) => !isReturnedInRangeSale(s, monthKeys));
    const monthPurchases = purchases.filter((p) => inMonth(p.purchaseDate || p.createdAt, year, m));
    const monthDevices = devices.filter((d) => inMonth(d.createdAt, year, m));
    monthly.push({
      month: m + 1,
      label: shortMonth(year, m),
      mobilePurchasesDuringMonth: round2(monthPurchases.reduce((sum, p) => sum + Number(p.totalCost || 0), 0)),
      purchaseCount: monthPurchases.length,
      devicesAdded: monthDevices.length,
      devicesSold: monthSummary.soldDevices,
      salesRevenue: monthSummary.completedSalesRevenue,
      purchaseCostOfSoldDevices: round2(monthActiveSales.reduce((sum, s) => sum + Number(s.totalCost || 0), 0)),
      completedSalesGrossProfit: monthSummary.completedSalesGrossProfit,
      actualGrossProfit: monthSummary.actualGrossProfit,
      extraProfit: monthSummary.totalExtraProfit,
      totalGrossProfit: monthSummary.totalGrossProfit,
      totalReturnsRefunds: round2(monthReturns.reduce((sum, r) => sum + Number(r.refundAmount || 0), 0)),
      totalRetainedDeductions: monthSummary.retainedAmount,
      returnRetainedProfit: monthSummary.returnRetainedProfit,
      returnRecoveryProfit: monthSummary.returnRecoveryProfit,
      originalProfitReversed: monthSummary.originalProfitReversed,
      returnedDevices: monthSummary.returnedDevices,
      totalExpenses: monthSummary.totalExpenses,
      expenseBreakdown: expenseBreakdown(monthExpenses),
      netBusinessProfit: monthSummary.netProfit
    });
  }

  res.json({
    period: range.period,
    from: range.from,
    to: range.to,
    year,
    totals: {
      orders: totals.totalOrders,
      soldDevices: totals.soldDevices,
      devicesAdded: devices.filter((d) => (!range.from || new Date(d.createdAt) >= range.from) && (!range.to || new Date(d.createdAt) <= range.to)).length,
      totalPurchaseAmount,
      totalSales: totals.totalSales,
      totalCost: purchaseCost,
      totalDiscount: round2(activeSales.reduce((sum, s) => sum + Number(s.discount || 0), 0)),
      grossProfit: totals.actualGrossProfit,
      additionalProfit: totals.totalExtraProfit,
      totalGrossProfit: totals.totalGrossProfit,
      completedSalesGrossProfit: totals.completedSalesGrossProfit,
      grossProfitBeforeReturns: totals.grossProfitBeforeReturns,
      originalProfitReversed: totals.originalProfitReversed,
      refunds: round2(data.returns.reduce((sum, r) => sum + Number(r.refundAmount || 0), 0)),
      deductions: totals.retainedAmount,
      returnRetainedProfit: totals.returnRetainedProfit,
      returnRecoveryProfit: totals.returnRecoveryProfit,
      returnCount: totals.returnCount,
      returnedDevices: totals.returnedDevices,
      netRevenue: totals.totalSales,
      netProfit: totals.netProfit,
      totalExpenses: expenseTotal,
      expenseBreakdown: exp,
      netBusinessProfit: totals.netProfit,
      expenseCount: totals.includedExpenses.length,
      yearNetProfit: yearTotals.netProfit,
      returnLoss: 0
    },
    daily,
    sales: data.sales,
    returns: data.returns,
    expenses: data.expenses,
    purchases: purchases.filter((p) => (!range.from || new Date(p.purchaseDate) >= range.from) && (!range.to || new Date(p.purchaseDate) <= range.to)),
    monthly
  });
});
