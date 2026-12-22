import mongoose from "mongoose";

const schema = new mongoose.Schema({
  profile: { type: mongoose.Schema.Types.ObjectId, ref: "SalaryProfile", required: true, index: true },
  personType: { type: String, enum: ["employee", "salesman"], required: true },
  personName: { type: String, required: true, trim: true },
  salesman: { type: mongoose.Schema.Types.ObjectId, ref: "Salesman", default: null },
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true, min: 2000 },
  amount: { type: Number, required: true, min: 0 },
  paymentDate: { type: Date, required: true },
  paymentMethod: { type: String, trim: true, default: "cash" },
  notes: { type: String, trim: true, default: "" },
  expense: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null },
  createdBy: { type: String, trim: true, default: "" }
}, { timestamps: true });

schema.index({ profile: 1, year: 1, month: 1 }, { unique: true });

export default mongoose.model("SalaryPayment", schema);
