import mongoose from "mongoose";
const schema = new mongoose.Schema({
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
  supplierName: { type: String, trim: true, default: "" },
  invoiceNumber: { type: String, trim: true, default: "" },
  purchaseDate: { type: Date, default: Date.now },
  items: [{ device: { type: mongoose.Schema.Types.ObjectId, ref: "Device" }, description: { type: String, default: "" }, cost: { type: Number, default: 0 }, quantity: { type: Number, default: 1 } }],
  totalCost: { type: Number, required: true, min: 0 },
  amountPaid: { type: Number, default: 0, min: 0 },
  outstanding: { type: Number, default: 0, min: 0 },
  paymentMethod: { type: String, trim: true, default: "cash" },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });
export default mongoose.model("Purchase", schema);
