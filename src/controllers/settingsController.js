import ShopSettings from "../models/ShopSettings.js";
import { asyncHandler } from "../utils/http.js";

export const getShopSettings = asyncHandler(async (req, res) => {
  const settings = await ShopSettings.findOne({ key: "default" }).lean();
  res.json(settings || { key: "default", shopName: "Mobile Shop POS", logoUrl: "", contactNumber: "", address: "" });
});

export const saveShopSettings = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const payload = {
    key: "default",
    shopName: String(body.shopName || "Mobile Shop POS").trim() || "Mobile Shop POS",
    logoUrl: String(body.logoUrl || "").trim(),
    contactNumber: String(body.contactNumber || "").trim(),
    address: String(body.address || "").trim()
  };
  const settings = await ShopSettings.findOneAndUpdate({ key: "default" }, payload, { new: true, upsert: true, runValidators: true });
  res.json(settings);
});
