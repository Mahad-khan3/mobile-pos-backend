import mongoose from "mongoose";

const invoiceSchema = new mongoose.Schema({
  invoiceNo: { type: String, required: true, unique: true, index: true },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", required: true, index: true },
  customerName: { type: String, default: "" },
  customerPhone: { type: String, default: "" },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
  salesman: { type: String, trim: true, default: "" },
  salesmanName: { type: String, trim: true, default: "" },
  salesmanId: { type: mongoose.Schema.Types.ObjectId, ref: "Salesman", default: null },
  items: { type: [mongoose.Schema.Types.Mixed], default: [] },
  subtotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  tax: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  amountPaid: { type: Number, default: 0 },
  remainingAmount: { type: Number, default: 0 },
  paymentStatus: { type: String, default: "paid" },
  paymentMethod: { type: String, default: "cash" },
  shopSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ["completed", "returned"], default: "completed" }
}, { timestamps: true });

export default mongoose.model("Invoice", invoiceSchema);
