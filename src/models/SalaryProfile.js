import mongoose from "mongoose";

const schema = new mongoose.Schema({
  personType: { type: String, enum: ["employee", "salesman"], required: true },
  name: { type: String, required: true, trim: true },
  roleTitle: { type: String, trim: true, default: "" },
  salesman: { type: mongoose.Schema.Types.ObjectId, ref: "Salesman", default: null },
  monthlySalary: { type: Number, required: true, min: 0 },
  active: { type: Boolean, default: true },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });

export default mongoose.model("SalaryProfile", schema);
