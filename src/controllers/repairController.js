import { z } from "zod";
import Repair from "../models/Repair.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const schema = z.object({
  customerName: z.string().min(1, "Customer name is required"),
  customerPhone: z.string().optional().default(""),
  deviceName: z.string().optional().default(""),
  imei: z.string().optional().default(""),
  issue: z.string().min(1, "Problem/issue is required"),
  status: z.enum(["Received","In Progress","Ready","Delivered","Cancelled"]).optional().default("Received"),
  technician: z.string().optional().default(""),
  cost: z.coerce.number().min(0).optional().default(0),
  serviceCharges: z.coerce.number().min(0).optional().default(0),
  amountPaid: z.coerce.number().min(0).optional().default(0),
  receivedDate: z.string().optional(),
  deliveredDate: z.string().optional().nullable(),
  notes: z.string().optional().default("")
});

function totals(d){
  const total = Number(d.cost||0) + Number(d.serviceCharges||0);
  const amountPaid = Number(d.amountPaid||0);
  return { total, amountPaid, remainingAmount: Math.max(0, total - amountPaid) };
}

export const listRepairs = asyncHandler(async (req,res)=>{
  const q = String(req.query.q||"").trim();
  const status = String(req.query.status||"").trim();
  const filter = {};
  if(status && status!=="all") filter.status = status;
  if(q) filter.$or = [
    { customerName: { $regex:q, $options:"i" } },
    { customerPhone: { $regex:q, $options:"i" } },
    { deviceName: { $regex:q, $options:"i" } },
    { imei: { $regex:q, $options:"i" } },
    { issue: { $regex:q, $options:"i" } }
  ];
  const items = await Repair.find(filter).sort({ createdAt:-1 }).limit(500);
  res.json(items);
});

export const createRepair = asyncHandler(async (req,res)=>{
  const data = schema.parse(req.body);
  const t = totals(data);
  const item = await Repair.create({
    ...data,
    ...t,
    receivedDate: data.receivedDate ? new Date(data.receivedDate) : new Date(),
    deliveredDate: data.deliveredDate ? new Date(data.deliveredDate) : (data.status === "Delivered" ? new Date() : null)
  });
  res.status(201).json(item);
});

export const updateRepair = asyncHandler(async (req,res)=>{
  const data = schema.partial().parse(req.body);
  const existing = await Repair.findById(req.params.id);
  if(!existing) throw new ApiError(404, "Repair ticket not found");
  const merged = { ...existing.toObject(), ...data };
  const t = totals(merged);
  const payload = { ...data, ...t };
  if(data.receivedDate) payload.receivedDate = new Date(data.receivedDate);
  if(data.deliveredDate !== undefined) payload.deliveredDate = data.deliveredDate ? new Date(data.deliveredDate) : null;
  if(data.status === "Delivered" && !payload.deliveredDate) payload.deliveredDate = new Date();
  const item = await Repair.findByIdAndUpdate(req.params.id, payload, { new:true, runValidators:true });
  res.json(item);
});

export const deleteRepair = asyncHandler(async (req,res)=>{
  const item = await Repair.findByIdAndDelete(req.params.id);
  if(!item) throw new ApiError(404, "Repair ticket not found");
  res.json({ message: "Repair deleted" });
});
