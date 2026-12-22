import mongoose from "mongoose";
const schema = new mongoose.Schema({
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
  supplierName: { type: String, trim: true, default: "" },
  amount: { type: Number, required: true, min: 0 },
  paymentDate: { type: Date, default: Date.now },
  paymentMethod: { type: String, trim: true, default: "cash" },
  reference: { type: String, trim: true, default: "" },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });
export default mongoose.model("SupplierPayment", schema);
