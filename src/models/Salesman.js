import mongoose from "mongoose";

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true },
  active: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model("Salesman", schema);
