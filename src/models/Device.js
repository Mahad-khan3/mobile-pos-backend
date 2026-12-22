import mongoose from "mongoose";

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    label: { type: String, default: "" }
  },
  { _id: false }
);

const deviceSchema = new mongoose.Schema(
  {
    phoneType: { type: String, enum: ["iPhone", "Android", "Google Pixel", "Samsung"], default: "Android", index: true },
    brand: { type: String, required: true, trim: true, index: true },
    model: { type: String, required: true, trim: true },
    modelNumber: { type: String, trim: true, default: "" },
    deviceName: { type: String, trim: true, default: "" },
    storage: { type: String, trim: true, default: "" },
    ram: { type: String, trim: true, default: "" },
    color: { type: String, trim: true, default: "" },
    category: { type: String, trim: true, default: "Box Pack", index: true },
    purchaseSource: { type: String, trim: true, default: "" },
    productImage: { type: String, trim: true, default: "" },

    imei1: { type: String, trim: true, default: "" },
    imei2: { type: String, trim: true, default: "" },
    serialNumber: { type: String, trim: true, default: "" },
    barcode: { type: String, trim: true, default: "" },

    batteryHealth: { type: Number, min: 0, max: 100 },
    batteryCapacityMah: { type: Number, min: 0 },
    batteryCycles: { type: Number, min: 0 },
    faceIdTouchId: { type: String, trim: true, default: "" },
    displayCondition: { type: String, trim: true, default: "" },
    panelChanged: { type: String, enum: ["Yes", "No", "Unknown"], default: "Unknown" },
    originalDisplay: { type: String, enum: ["Yes", "No", "Unknown"], default: "Unknown" },
    backGlassCondition: { type: String, trim: true, default: "" },
    bodyCondition: { type: String, trim: true, default: "" },
    cameraCondition: { type: String, trim: true, default: "" },
    speakerCondition: { type: String, trim: true, default: "" },
    microphoneCondition: { type: String, trim: true, default: "" },
    networkCondition: { type: String, trim: true, default: "" },
    waterDamageStatus: { type: String, enum: ["None", "Suspected", "Confirmed", "Unknown"], default: "Unknown" },
    repairHistory: { type: String, trim: true, default: "" },
    conditionNotes: { type: String, trim: true, default: "" },
    overallCondition: { type: String, trim: true, default: "" },
    waterResistance: { type: String, trim: true, default: "" },
    touchPanelCondition: { type: String, trim: true, default: "" },
    faceIdStatus: { type: String, trim: true, default: "" },
    touchIdStatus: { type: String, trim: true, default: "" },

    ptaStatus: { type: String, trim: true, default: "Unknown", index: true },

    purchasePrice: { type: Number, required: true, min: 0 },
    actualSellingPrice: { type: Number, min: 0, default: 0 },
    askingPrice: { type: Number, min: 0, default: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    displayPrice: { type: Number, min: 0, default: 0 },
    minimumSellingPrice: { type: Number, min: 0, default: 0 },
    expectedProfit: { type: Number, default: 0 },
    supplier: { type: String, trim: true, default: "" },
    purchaseDate: { type: Date },
    warrantyPeriod: { type: String, trim: true, default: "" },

    images: {
      front: { type: String, default: "" },
      back: { type: String, default: "" },
      side: { type: String, default: "" },
      additional: { type: [imageSchema], default: [] }
    },

    status: { type: String, enum: ["Available", "Reserved", "Sold", "Returned", "Inspection", "Damaged", "Not Sellable"], default: "Available", index: true },
    soldAt: { type: Date },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    deviceModelId: { type: mongoose.Schema.Types.ObjectId, ref: "DeviceModel" }
  },
  { timestamps: true }
);

deviceSchema.index({ imei1: 1 }, { unique: true, sparse: true, partialFilterExpression: { imei1: { $type: "string", $gt: "" } } });
deviceSchema.index({ imei2: 1 }, { unique: true, sparse: true, partialFilterExpression: { imei2: { $type: "string", $gt: "" } } });

deviceSchema.pre("validate", function calcProfit(next) {
  if ((this.displayPrice == null || this.displayPrice === 0) && this.sellingPrice) this.displayPrice = this.sellingPrice;
  if ((this.sellingPrice == null || this.sellingPrice === 0) && this.displayPrice) this.sellingPrice = this.displayPrice;
  if (this.askingPrice == null || this.askingPrice === 0) this.askingPrice = this.displayPrice || this.sellingPrice || 0;
  if (!this.displayPrice || this.displayPrice === 0) this.displayPrice = this.askingPrice;
  if (this.actualSellingPrice == null || this.actualSellingPrice === 0) this.actualSellingPrice = this.minimumSellingPrice || 0;
  if (!this.minimumSellingPrice || this.minimumSellingPrice === 0) this.minimumSellingPrice = this.actualSellingPrice;
  if (typeof this.sellingPrice === "number" && typeof this.purchasePrice === "number") {
    this.expectedProfit = Number((this.sellingPrice - this.purchasePrice).toFixed(2));
  }
  next();
});

export default mongoose.model("Device", deviceSchema);
