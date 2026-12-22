import mongoose from "mongoose";

const shopSettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: "default" },
  shopName: { type: String, default: "Mobile Shop POS" },
  logoUrl: { type: String, default: "" },
  contactNumber: { type: String, default: "" },
  address: { type: String, default: "" }
}, { timestamps: true });

export default mongoose.model("ShopSettings", shopSettingsSchema);
