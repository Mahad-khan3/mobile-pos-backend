import { z } from "zod";
import DeviceModel from "../models/DeviceModel.js";
import { asyncHandler, ApiError } from "../utils/http.js";
import { escapeRegex } from "../utils/device.js";

const schema = z.object({
  brand: z.string().min(1),
  modelName: z.string().min(1),
  modelNumber: z.string().optional().default(""),
  ramOptions: z.array(z.string()).optional().default([]),
  storageOptions: z.array(z.string()).optional().default([]),
  processor: z.string().optional().default(""),
  displaySize: z.string().optional().default(""),
  displayType: z.string().optional().default(""),
  batteryCapacity: z.string().optional().default(""),
  cameraSpecs: z.string().optional().default(""),
  os: z.string().optional().default(""),
  colorOptions: z.array(z.string()).optional().default([]),
  imageUrl: z.string().optional().default(""),
  releaseYear: z.coerce.number().int().min(1990).max(2100).optional()
});

export const listDeviceModels = asyncHandler(async (req, res) => {
  const { q = "", brand = "" } = req.query;
  const filter = {};
  if (brand) filter.brand = { $regex: `^${escapeRegex(brand)}$`, $options: "i" };
  if (q) {
    filter.$or = [
      { brand: { $regex: q, $options: "i" } },
      { modelName: { $regex: q, $options: "i" } },
      { modelNumber: { $regex: q, $options: "i" } }
    ];
  }
  const items = await DeviceModel.find(filter).sort({ brand: 1, modelName: 1 }).limit(500);
  res.json(items);
});

export const getDeviceModel = asyncHandler(async (req, res) => {
  const item = await DeviceModel.findById(req.params.id);
  if (!item) throw new ApiError(404, "Device model not found");
  res.json(item);
});

export const createDeviceModel = asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  const item = await DeviceModel.create(data);
  res.status(201).json(item);
});

export const updateDeviceModel = asyncHandler(async (req, res) => {
  const data = schema.partial().parse(req.body);
  const item = await DeviceModel.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "Device model not found");
  res.json(item);
});

export const deleteDeviceModel = asyncHandler(async (req, res) => {
  const item = await DeviceModel.findByIdAndDelete(req.params.id);
  if (!item) throw new ApiError(404, "Device model not found");
  res.json({ message: "Device model deleted" });
});

export const listBrands = asyncHandler(async (req, res) => {
  const brands = await DeviceModel.distinct("brand");
  res.json(brands.sort((a,b)=>a.localeCompare(b)));
});
