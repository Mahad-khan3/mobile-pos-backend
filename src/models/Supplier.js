import mongoose from "mongoose";
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: "" },
  email: { type: String, trim: true, default: "" },
  address: { type: String, trim: true, default: "" },
  company: { type: String, trim: true, default: "" },
  notes: { type: String, trim: true, default: "" },
  outstandingBalance: { type: Number, default: 0 }
}, { timestamps: true });
export default mongoose.model("Supplier", schema);
