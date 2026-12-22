import express from "express";
import cors from "cors";
import morgan from "morgan";
import session from "express-session";
import MongoStore from "connect-mongo";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { connectDB } from "./config/db.js";
import { seedAdmin } from "./utils/seedAdmin.js";
import authRoutes from "./routes/authRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import deviceModelRoutes from "./routes/deviceModelRoutes.js";
import deviceRoutes from "./routes/deviceRoutes.js";
import saleRoutes from "./routes/saleRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import customerRoutes from "./routes/customerRoutes.js";
import supplierRoutes from "./routes/supplierRoutes.js";
import purchaseRoutes from "./routes/purchaseRoutes.js";
import repairRoutes from "./routes/repairRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import settingsRoutes from "./routes/settingsRoutes.js";
import salesmanRoutes from "./routes/salesmanRoutes.js";
import expenseRoutes from "./routes/expenseRoutes.js";
import salaryRoutes from "./routes/salaryRoutes.js";
import { notFound, errorHandler } from "./middleware/error.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, "../uploads");
const sessionCacheTtl = 1000 * 15;
const mongoSessionStore = MongoStore.create({
  mongoUrl: process.env.MONGODB_URI,
  collectionName: "sessions",
  touchAfter: sessionCacheTtl
});
const sessionCache = new Map();
function pruneSessionCache() {
  const now = Date.now();
  for (const [sid, item] of sessionCache) {
    if (item.expires <= now) sessionCache.delete(sid);
  }
}
const fastSessionStore = Object.create(mongoSessionStore);
fastSessionStore.get = (sid, cb) => {
  pruneSessionCache();
  const hit = sessionCache.get(sid);
  if (hit) return cb(null, hit.session);
  mongoSessionStore.get(sid, (err, session) => {
    if (err) return cb(err);
    if (session) sessionCache.set(sid, { session, expires: Date.now() + sessionCacheTtl, touched: Date.now() });
    cb(null, session);
  });
};
fastSessionStore.set = (sid, session, cb) => {
  sessionCache.set(sid, { session, expires: Date.now() + sessionCacheTtl, touched: Date.now() });
  mongoSessionStore.set(sid, session, cb);
};
fastSessionStore.destroy = (sid, cb) => {
  sessionCache.delete(sid);
  mongoSessionStore.destroy(sid, cb);
};
fastSessionStore.touch = (sid, session, cb) => {
  const hit = sessionCache.get(sid);
  if (hit) {
    hit.session = session;
    if (Date.now() - hit.touched < sessionCacheTtl) {
      if (cb) cb(null);
      return;
    }
    hit.touched = Date.now();
  }
  mongoSessionStore.touch(sid, session, cb);
};

await connectDB(process.env.MONGODB_URI);
await seedAdmin();

app.set("trust proxy", 1);
app.use(morgan("dev"));
app.use(express.json({ limit: "2mb" }));
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  credentials: true
}));
app.use("/uploads", express.static(uploadsDir));

app.use(session({
  name: "mspos.sid",
  secret: process.env.SESSION_SECRET || "change-me",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: 1000 * 60 * 60 * 24 * 7
  },
  store: fastSessionStore
}));

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/device-models", deviceModelRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/sales", saleRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/repairs", repairRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/salesmen", salesmanRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/salaries", salaryRoutes);

app.use(notFound);
app.use(errorHandler);

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
