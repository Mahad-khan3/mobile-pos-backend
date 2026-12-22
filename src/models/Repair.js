import mongoose from "mongoose";
const schema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
  customerName: { type: String, trim: true, default: "" },
  customerPhone: { type: String, trim: true, default: "" },
  device: { type: mongoose.Schema.Types.ObjectId, ref: "Device" },
  deviceName: { type: String, trim: true, default: "" },
  imei: { type: String, trim: true, default: "" },
  issue: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["Received", "In Progress", "Ready", "Delivered", "Cancelled"], default: "Received" },
  technician: { type: String, trim: true, default: "" },
  cost: { type: Number, default: 0, min: 0 },
  serviceCharges: { type: Number, default: 0, min: 0 },
  total: { type: Number, default: 0, min: 0 },
  amountPaid: { type: Number, default: 0, min: 0 },
  remainingAmount: { type: Number, default: 0, min: 0 },
  receivedDate: { type: Date, default: Date.now },
  deliveredDate: { type: Date },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });
export default mongoose.model("Repair", schema);
