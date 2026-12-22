import { ApiError } from "../utils/http.js";

export function requireAuth(req, res, next) {
  if (req.session?.admin?.id) return next();
  return next(new ApiError(401, "Authentication required"));
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.admin?.id) return next(new ApiError(401, "Authentication required"));
    const role = req.session.admin.role || "admin";
    if (roles.length && !roles.includes(role)) return next(new ApiError(403, "Admin access required"));
    return next();
  };
}

export const requireAdmin = requireAuth;
export const requireAdminOnly = requireRole("admin");

export function isAdminRequest(req) {
  return (req.session?.admin?.role || "admin") === "admin";
}

export function publicDevice(item) {
  const obj = item?.toObject ? item.toObject() : item;
  if (!obj || typeof obj !== "object") return obj;
  const clean = { ...obj };
  ["purchasePrice", "actualSellingPrice", "minimumSellingPrice", "expectedProfit", "supplier", "purchaseSource", "purchaseDate", "warrantyPeriod", "saleId"].forEach((key) => delete clean[key]);
  const display = clean.askingPrice ?? clean.displayPrice ?? clean.sellingPrice ?? 0;
  clean.askingPrice = display;
  clean.displayPrice = display;
  clean.sellingPrice = display;
  return clean;
}

export function publicSale(sale) {
  const obj = sale?.toObject ? sale.toObject() : sale;
  if (!obj || typeof obj !== "object") return obj;
  const clean = { ...obj };
  ["totalCost", "profit", "additionalProfit", "notes", "overrideReason", "minPriceOverride", "returnNotes", "returnedBy", "refundAmount", "deductionAmount", "refundMethod", "refundStatus"].forEach((key) => delete clean[key]);
  clean.items = (clean.items || []).map((it) => {
    const item = { ...it };
    ["device", "purchasePrice", "minimumSellingPrice", "additionalProfit", "profit", "lineDiscount"].forEach((key) => delete item[key]);
    return item;
  });
  return clean;
}

export function forRole(item, req) {
  return isAdminRequest(req) ? item : (Array.isArray(item) ? item.map((x) => (x?.items ? publicSale(x) : publicDevice(x))) : (item?.items ? publicSale(item) : publicDevice(item)));
}
