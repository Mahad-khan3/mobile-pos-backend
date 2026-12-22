import mongoose from "mongoose";
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: "" },
  email: { type: String, trim: true, default: "" },
  address: { type: String, trim: true, default: "" },
  notes: { type: String, trim: true, default: "" },
  totalSpent: { type: Number, default: 0 },
  outstandingBalance: { type: Number, default: 0 }
}, { timestamps: true });
schema.index({ name: "text", phone: "text", email: "text" });
export default mongoose.model("Customer", schema);
