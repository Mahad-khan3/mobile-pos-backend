import Sale from "../models/Sale.js";
import { asyncHandler } from "../utils/http.js";
import { isReturnedInRangeSale, loadAccountingData, resolveRange, returnedSaleKeySet, round2, summarizeAccounting } from "../utils/accounting.js";

export const getDashboard = asyncHandler(async (req, res) => {
  const range = resolveRange(req.query);
  const data = await loadAccountingData({ from: range.from, to: range.to });
  const summary = summarizeAccounting(data, {
    from: range.from,
    to: range.to,
    excludeMonthlyCategories: range.period === "today"
  });
  const keys = returnedSaleKeySet(data.returns);
  const activeSales = data.sales.filter((s) => !isReturnedInRangeSale(s, keys));
  const recentSales = activeSales.slice(0, 8);
  const grouped = new Map();
  for (const s of activeSales) {
    const id = String(s.salesmanId || s.salesmanName || s.salesman || "unassigned");
    const name = s.salesmanName || s.salesman || "Unassigned";
    const row = grouped.get(id) || { salesmanId: s.salesmanId || null, salesmanName: name, totalSalesRevenue: 0, extraProfit: 0, orders: 0, devicesSold: 0 };
    row.totalSalesRevenue = round2(row.totalSalesRevenue + Number(s.total || 0));
    row.extraProfit = round2(row.extraProfit + Number(s.additionalProfit || 0));
    row.orders += 1;
    row.devicesSold += (Array.isArray(s.items) ? s.items.length : 0);
    grouped.set(id, row);
  }
  const salesmanPerformance = Array.from(grouped.values()).sort((a, b) => b.totalSalesRevenue - a.totalSalesRevenue).slice(0, 20);

  res.json({
    range,
    stats: {
      ...data.stock,
      repairCount: data.repairCount,
      repairRevenue: data.repairRevenue,
      ...summary,
      returnedDevicesCount: summary.returnedDevices
    },
    salesmanPerformance,
    recentSales
  });
});
