import mongoose from "mongoose";

const deviceModelSchema = new mongoose.Schema(
  {
    brand: { type: String, required: true, trim: true, index: true },
    modelName: { type: String, required: true, trim: true },
    modelNumber: { type: String, trim: true, default: "" },
    ramOptions: { type: [String], default: [] },
    storageOptions: { type: [String], default: [] },
    processor: { type: String, trim: true, default: "" },
    displaySize: { type: String, trim: true, default: "" },
    displayType: { type: String, trim: true, default: "" },
    batteryCapacity: { type: String, trim: true, default: "" },
    cameraSpecs: { type: String, trim: true, default: "" },
    os: { type: String, trim: true, default: "" },
    colorOptions: { type: [String], default: [] },
    imageUrl: { type: String, trim: true, default: "" },
    releaseYear: { type: Number, min: 1990, max: 2100 }
  },
  { timestamps: true }
);

deviceModelSchema.index({ brand: 1, modelName: 1, modelNumber: 1 });

export default mongoose.model("DeviceModel", deviceModelSchema);
