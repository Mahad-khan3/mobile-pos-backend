import mongoose from "mongoose";

const returnSchema = new mongoose.Schema({
  returnRefNo: { type: String, unique: true, index: true },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", required: true, index: true },
  invoiceNo: { type: String, default: "" },
  customerName: { type: String, default: "" },
  customerPhone: { type: String, default: "" },
  items: { type: [mongoose.Schema.Types.Mixed], default: [] },
  originalSaleAmount: { type: Number, required: true, min: 0 },
  originalAmountPaid: { type: Number, default: 0, min: 0 },
  deductionAmount: { type: Number, default: 0, min: 0 },
  refundAmount: { type: Number, default: 0, min: 0 },
  netCashRetained: { type: Number, default: 0 },
  originalCost: { type: Number, default: 0, min: 0 },
  originalProfit: { type: Number, default: 0 },
  originalActualProfit: { type: Number, default: 0 },
  originalExtraProfit: { type: Number, default: 0 },
  netProfitLoss: { type: Number, default: 0 },
  reason: { type: String, required: true },
  notes: { type: String, default: "" },
  returnDate: { type: Date, default: Date.now },
  refundMethod: { type: String, default: "cash" },
  restockStatus: { type: String, default: "Returned" },
  status: { type: String, enum: ["completed"], default: "completed" },
  createdBy: { type: String, default: "" }
}, { timestamps: true });

returnSchema.pre("validate", function setRef(next) {
  if (!this.returnRefNo) {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}`;
    this.returnRefNo = `RET-${ymd}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
  }
  next();
});

export default mongoose.model("Return", returnSchema);
