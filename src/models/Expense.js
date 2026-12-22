import mongoose from "mongoose";

const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  expenseDate: { type: Date, required: true },
  paymentMethod: { type: String, trim: true, default: "cash" },
  notes: { type: String, trim: true, default: "" },
  salaryPayment: { type: mongoose.Schema.Types.ObjectId, ref: "SalaryPayment", default: null },
  createdBy: { type: String, trim: true, default: "" }
}, { timestamps: true });

schema.index({ expenseDate: -1 });
schema.index({ category: 1, expenseDate: -1 });

export default mongoose.model("Expense", schema);
