import { z } from "zod";
import Device from "../models/Device.js";
import DeviceModel from "../models/DeviceModel.js";
import { asyncHandler, ApiError } from "../utils/http.js";
import { escapeRegex, isValidImei, normalizeImei } from "../utils/device.js";
import { forRole, isAdminRequest } from "../middleware/auth.js";

const imageSchema = z.object({ url: z.string().min(1), label: z.string().optional().default("") });
const deviceSchema = z.object({
  phoneType: z.enum(["iPhone", "Android", "Google Pixel", "Samsung"]).optional().default("Android"),
  brand: z.string().min(1),
  model: z.string().min(1),
  modelNumber: z.string().optional().default(""),
  deviceName: z.string().optional().default(""),
  storage: z.string().optional().default(""),
  ram: z.string().optional().default(""),
  color: z.string().optional().default(""),
  category: z.string().min(1),
  purchaseSource: z.string().optional().default(""),
  productImage: z.string().optional().default(""),
  imei1: z.string().optional().default(""),
  imei2: z.string().optional().default(""),
  serialNumber: z.string().optional().default(""),
  barcode: z.string().optional().default(""),
  batteryHealth: z.coerce.number().min(0).max(100).optional(),
  batteryCapacityMah: z.coerce.number().min(0).optional(),
  batteryCycles: z.coerce.number().min(0).optional(),
  faceIdTouchId: z.string().optional().default(""),
  displayCondition: z.string().optional().default(""),
  panelChanged: z.enum(["Yes", "No", "Unknown"]).optional().default("Unknown"),
  originalDisplay: z.enum(["Yes", "No", "Unknown"]).optional().default("Unknown"),
  backGlassCondition: z.string().trim().default(""),
  bodyCondition: z.string().optional().default(""),
  cameraCondition: z.string().optional().default(""),
  speakerCondition: z.string().optional().default(""),
  microphoneCondition: z.string().optional().default(""),
  networkCondition: z.string().optional().default(""),
  waterDamageStatus: z.enum(["None", "Suspected", "Confirmed", "Unknown"]).optional().default("Unknown"),
  repairHistory: z.string().optional().default(""),
  conditionNotes: z.string().optional().default(""),
  overallCondition: z.string().optional().default(""),
  waterResistance: z.string().optional().default(""),
  touchPanelCondition: z.string().optional().default(""),
  faceIdStatus: z.string().optional().default(""),
  touchIdStatus: z.string().optional().default(""),
  ptaStatus: z.string().optional().default("Unknown"),
  purchasePrice: z.coerce.number().min(0),
  actualSellingPrice: z.coerce.number().min(0).optional(),
  askingPrice: z.coerce.number().min(0).optional(),
  sellingPrice: z.coerce.number().min(0).optional(),
  displayPrice: z.coerce.number().min(0).optional(),
  minimumSellingPrice: z.coerce.number().min(0).optional().default(0),
  supplier: z.string().optional().default(""),
  purchaseDate: z.string().optional().or(z.literal("")),
  warrantyPeriod: z.string().optional().default(""),
  images: z.object({ front: z.string().optional().default(""), back: z.string().optional().default(""), side: z.string().optional().default(""), additional: z.array(imageSchema).optional().default([]) }).optional().default({ front: "", back: "", side: "", additional: [] }),
  status: z.enum(["Available", "Reserved", "Sold", "Returned", "Inspection", "Damaged", "Not Sellable"]).optional(),
  deviceModelId: z.string().optional().nullable()
});

function cleanPayload(data) {
  const payload = { ...data };
  payload.imei1 = normalizeImei(payload.imei1);
  payload.imei2 = normalizeImei(payload.imei2);
  if (payload.imei1 && !isValidImei(payload.imei1)) throw new ApiError(400, "IMEI 1 is invalid");
  if (payload.imei2 && !isValidImei(payload.imei2)) throw new ApiError(400, "IMEI 2 is invalid");
  if (payload.imei1 && payload.imei2 && payload.imei1 === payload.imei2) throw new ApiError(400, "IMEI 1 and IMEI 2 cannot be the same");

  // safe migration: old separate categories become Android
  if (payload.phoneType === "Google Pixel" || payload.phoneType === "Samsung") payload.phoneType = "Android";
  if (payload.brand === "Google" && !payload.phoneType) payload.phoneType = "Android";

  if (payload.askingPrice == null && payload.displayPrice != null) payload.askingPrice = payload.displayPrice;
  if (payload.askingPrice == null && payload.sellingPrice != null) payload.askingPrice = payload.sellingPrice;
  if (payload.displayPrice == null && payload.askingPrice != null) payload.displayPrice = payload.askingPrice;
  if (payload.sellingPrice == null && payload.askingPrice != null) payload.sellingPrice = payload.askingPrice;
  if (payload.actualSellingPrice == null && payload.minimumSellingPrice != null) payload.actualSellingPrice = payload.minimumSellingPrice;
  if (payload.minimumSellingPrice == null && payload.actualSellingPrice != null) payload.minimumSellingPrice = payload.actualSellingPrice;
  if (payload.touchPanelCondition == null && payload.displayCondition) payload.touchPanelCondition = payload.displayCondition;
  if (payload.faceIdStatus == null && payload.faceIdTouchId) payload.faceIdStatus = payload.faceIdTouchId;
  if (payload.touchIdStatus == null && payload.faceIdTouchId) payload.touchIdStatus = payload.faceIdTouchId;

  const isIphone = payload.phoneType === "iPhone";
  if (isIphone) {
    payload.batteryCapacityMah = undefined;
    if (payload.batteryHealth != null && (Number(payload.batteryHealth) < 0 || Number(payload.batteryHealth) > 100)) {
      throw new ApiError(400, "iPhone battery health must be between 0 and 100%");
    }
  } else {
    payload.batteryHealth = undefined;
    payload.faceIdTouchId = "";
    payload.faceIdStatus = "";
    payload.touchIdStatus = "";
    payload.waterResistance = "";
  }

  if (payload.purchaseDate === "") delete payload.purchaseDate;
  if (!payload.deviceModelId) delete payload.deviceModelId;
  return payload;
}

async function ensureNoDuplicateImei(payload, ignoreId = null) {
  const imeis = [payload.imei1, payload.imei2].filter(Boolean);
  if (imeis.length === 0) return;
  const or = imeis.flatMap((v) => [{ imei1: v }, { imei2: v }]);
  const query = { $or: or };
  if (ignoreId) query._id = { $ne: ignoreId };
  const dup = await Device.findOne(query).select("_id brand model imei1 imei2");
  if (dup) throw new ApiError(409, `Duplicate IMEI found on existing device: ${dup.brand} ${dup.model}`);
}

export const listDevices = asyncHandler(async (req, res) => {
  const { q = "", status = "", category = "", brand = "", phoneType = "", ptaStatus = "" } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (phoneType === "Android") filter.phoneType = { $in: ["Android", "Samsung", "Google Pixel"] };
  else if (phoneType) filter.phoneType = phoneType;
  if (ptaStatus) filter.ptaStatus = ptaStatus;
  if (brand) filter.brand = { $regex: `^${escapeRegex(brand)}$`, $options: "i" };
  if (q) {
    filter.$or = [
      { brand: { $regex: q, $options: "i" } },
      { model: { $regex: q, $options: "i" } },
      { modelNumber: { $regex: q, $options: "i" } },
      { imei1: { $regex: q, $options: "i" } },
      { imei2: { $regex: q, $options: "i" } },
      { serialNumber: { $regex: q, $options: "i" } },
      { barcode: { $regex: q, $options: "i" } }
    ];
  }
  const items = await Device.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json(isAdminRequest(req) ? items : items.map((item) => {
    const obj = item.toObject();
    delete obj.purchasePrice;
    delete obj.actualSellingPrice;
    delete obj.minimumSellingPrice;
    delete obj.expectedProfit;
    delete obj.supplier;
    delete obj.purchaseSource;
    delete obj.purchaseDate;
    delete obj.warrantyPeriod;
    delete obj.saleId;
    const display = obj.askingPrice ?? obj.displayPrice ?? obj.sellingPrice ?? 0;
    obj.askingPrice = display;
    obj.displayPrice = display;
    obj.sellingPrice = display;
    return obj;
  }));
});

export const getDevice = asyncHandler(async (req, res) => {
  const item = await Device.findById(req.params.id).populate("deviceModelId");
  if (!item) throw new ApiError(404, "Device not found");
  res.json(forRole(item, req));
});

export const createDevice = asyncHandler(async (req, res) => {
  const payload = cleanPayload(deviceSchema.parse(req.body));
  await ensureNoDuplicateImei(payload);
  const item = await Device.create(payload);
  res.status(201).json(item);
});

export const updateDevice = asyncHandler(async (req, res) => {
  const payload = cleanPayload(deviceSchema.partial().parse(req.body));
  const existing = await Device.findById(req.params.id);
  if (!existing) throw new ApiError(404, "Device not found");
  if (existing.status === "Sold") throw new ApiError(400, "Sold devices cannot be edited");
  await ensureNoDuplicateImei(payload, req.params.id);
  Object.assign(existing, payload);
  await existing.save();
  res.json(existing);
});

export const deleteDevice = asyncHandler(async (req, res) => {
  const existing = await Device.findById(req.params.id);
  if (!existing) throw new ApiError(404, "Device not found");
  await Device.deleteOne({ _id: existing._id });
  res.json({ message: "Device deleted permanently" });
});

export const checkImei = asyncHandler(async (req, res) => {
  const imei = normalizeImei(req.query.imei || "");
  const excludeId = req.query.excludeId;
  if (!imei) return res.json({ exists: false, valid: false, imei });
  const valid = isValidImei(imei);
  const q = { $or: [{ imei1: imei }, { imei2: imei }] };
  if (excludeId) q._id = { $ne: excludeId };
  const found = await Device.findOne(q).select("brand model imei1 imei2 status");
  res.json({ imei, valid, exists: !!found, device: found });
});

export const identifyDevice = asyncHandler(async (req, res) => {
  const imei = normalizeImei(req.body?.imei || req.query?.imei || "");
  if (!imei) throw new ApiError(400, "IMEI is required");
  const valid = isValidImei(imei);
  const tac = imei.slice(0, 8);

  let external = null;
  if (process.env.DEVICE_API_KEY && process.env.DEVICE_API_URL) {
    try {
      const url = `${process.env.DEVICE_API_URL}${encodeURIComponent(imei)}`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${process.env.DEVICE_API_KEY}` } });
      if (r.ok) external = await r.json();
    } catch {
      external = null;
    }
  }

  const q = String(req.body?.query || "").trim();
  let suggestions = [];
  if (q) {
    suggestions = await DeviceModel.find({
      $or: [{ brand: { $regex: q, $options: "i" } }, { modelName: { $regex: q, $options: "i" } }, { modelNumber: { $regex: q, $options: "i" } }]
    }).limit(8);
  }

  res.json({
    imei,
    valid,
    tac,
    source: external ? "external-api" : "local-catalog/manual",
    external,
    suggestions,
    note: "Automatic specification lookup depends on configured data sources. Verify model before saving."
  });
});
