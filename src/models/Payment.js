import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  type: { type: String, enum: ["sale", "refund", "adjustment"], required: true, index: true },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", required: true, index: true },
  invoiceNo: { type: String, default: "" },
  returnRecord: { type: mongoose.Schema.Types.ObjectId, ref: "Return", default: null },
  method: { type: String, default: "cash" },
  amount: { type: Number, required: true, min: 0 },
  reference: { type: String, default: "" },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdBy: { type: String, default: "" }
}, { timestamps: true });

export default mongoose.model("Payment", paymentSchema);
