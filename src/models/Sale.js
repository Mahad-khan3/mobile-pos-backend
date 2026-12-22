import mongoose from "mongoose";

const saleItemSchema = new mongoose.Schema(
  {
    device: { type: mongoose.Schema.Types.ObjectId, ref: "Device", required: true },
    label: { type: String, required: true },
    imei: { type: String, default: "" },
    brand: { type: String, default: "" },
    model: { type: String, default: "" },
    modelNumber: { type: String, default: "" },
    storage: { type: String, default: "" },
    ram: { type: String, default: "" },
    color: { type: String, default: "" },
    batteryHealth: { type: Number },
    ptaStatus: { type: String, default: "" },
    condition: { type: String, default: "" },
    specs: { type: mongoose.Schema.Types.Mixed, default: {} },
    visibleSpecs: { type: [String], default: [] },
    purchasePrice: { type: Number, required: true, min: 0 },
    minimumSellingPrice: { type: Number, default: 0, min: 0 },
    askingPrice: { type: Number, default: 0, min: 0 },
    salePrice: { type: Number, required: true, min: 0 },
    additionalProfit: { type: Number, default: 0 },
    profit: { type: Number, required: true }
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    method: { type: String, enum: ["cash", "bank_transfer", "online", "card", "mobile_wallet", "other", "jazzcash", "easypaisa"], required: true },
    amount: { type: Number, required: true, min: 0 },
    bankName: { type: String, default: "" },
    accountHolderName: { type: String, default: "" },
    accountNumber: { type: String, default: "" },
    accountCode: { type: String, default: "" },
    branchName: { type: String, default: "" },
    transactionReference: { type: String, default: "" },
    note: { type: String, default: "" }
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    invoiceNo: { type: String, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
    customerName: { type: String, trim: true, default: "Walk-in Customer" },
    customerPhone: { type: String, trim: true, default: "" },
    salesman: { type: String, trim: true, default: "" },
    salesmanName: { type: String, trim: true, default: "" },
    salesmanId: { type: mongoose.Schema.Types.ObjectId, ref: "Salesman", default: null },
    items: { type: [saleItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    totalCost: { type: Number, required: true, min: 0 },
    profit: { type: Number, required: true },
    additionalProfit: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: ["cash", "bank_transfer", "online", "mixed", "card", "bank", "mobile_wallet", "credit", "partial", "jazzcash", "easypaisa", "other"], default: "cash" },
    paymentStatus: { type: String, enum: ["paid", "partial", "unpaid"], default: "paid" },
    payments: { type: [paymentSchema], default: [] },
    amountPaid: { type: Number, default: 0, min: 0 },
    remainingAmount: { type: Number, default: 0, min: 0 },
    warranty: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
    shopSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    minPriceOverride: { type: Boolean, default: false },
    overrideReason: { type: String, trim: true, default: "" },
    status: { type: String, enum: ["completed", "returned", "partially_returned"], default: "completed" },
    returnRefNo: { type: String, trim: true, default: "" },
    returnedAt: { type: Date },
    returnDate: { type: Date },
    returnReason: { type: String, trim: true, default: "" },
    returnNotes: { type: String, trim: true, default: "" },
    refundAmount: { type: Number, default: 0, min: 0 },
    deductionAmount: { type: Number, default: 0, min: 0 },
    refundMethod: { type: String, trim: true, default: "" },
    refundStatus: { type: String, enum: ["none", "full", "partial", "deduction"], default: "none" },
    returnedBy: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

saleSchema.pre("validate", function setInvoice(next) {
  if (!this.invoiceNo) {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    this.invoiceNo = `INV-${ymd}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  }
  next();
});

export default mongoose.model("Sale", saleSchema);

