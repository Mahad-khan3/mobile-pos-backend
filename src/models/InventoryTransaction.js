import mongoose from "mongoose";

const inventoryTransactionSchema = new mongoose.Schema({
  type: { type: String, enum: ["sale", "sale_delete", "return", "manual"], required: true, index: true },
  device: { type: mongoose.Schema.Types.ObjectId, ref: "Device", default: null },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", default: null },
  returnRecord: { type: mongoose.Schema.Types.ObjectId, ref: "Return", default: null },
  imei: { type: String, default: "" },
  fromStatus: { type: String, default: "" },
  toStatus: { type: String, default: "" },
  actor: { type: String, default: "" },
  details: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

export default mongoose.model("InventoryTransaction", inventoryTransactionSchema);
