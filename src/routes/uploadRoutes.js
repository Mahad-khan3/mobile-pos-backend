import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { v2 as cloudinary } from "cloudinary";
import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadDir = process.env.VERCEL ? "/tmp/mobile-shop-pos-uploads" : path.resolve(__dirname, "../../uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safe}`);
  }
});

function fileFilter(req, file, cb) {
  if (!file.mimetype.startsWith("image/")) return cb(new ApiError(400, "Only image files are allowed"));
  cb(null, true);
}

const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

const hasCloudinary = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
if (hasCloudinary) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
}

const router = Router();
router.use(requireAdmin);

router.post("/image", upload.single("image"), asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "Image file is required");
  let url;
  let provider = "local";
  if (hasCloudinary) {
    const result = await cloudinary.uploader.upload(req.file.path, { folder: "mobile-shop-pos" });
    url = result.secure_url;
    provider = "cloudinary";
    fs.unlink(req.file.path, () => {});
  } else {
    const base = `${req.protocol}://${req.get("host")}`;
    url = `${base}/uploads/${req.file.filename}`;
  }
  res.status(201).json({ url, provider, filename: req.file.filename });
}));

export default router;
