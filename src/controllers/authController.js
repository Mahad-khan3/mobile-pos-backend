import bcrypt from "bcrypt";
import { z } from "zod";
import Admin from "../models/Admin.js";
import { asyncHandler, ApiError } from "../utils/http.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

const profileSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email()
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(100)
});

function setSession(req, admin) {
  req.session.admin = { id: admin._id.toString(), email: admin.email, name: admin.name, role: admin.role };
}

export const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const admin = await Admin.findOne({ email: email.toLowerCase().trim() });
  if (!admin) throw new ApiError(401, "Invalid email or password");
  const ok = await admin.comparePassword(password);
  if (!ok) throw new ApiError(401, "Invalid email or password");
  setSession(req, admin);
  res.json({ admin: admin.toSafeJSON() });
});

export const me = asyncHandler(async (req, res) => {
  const admin = await Admin.findById(req.session.admin.id);
  if (!admin) {
    req.session.destroy(() => {});
    throw new ApiError(401, "Session expired");
  }
  res.json({ admin: admin.toSafeJSON() });
});

export const logout = asyncHandler(async (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ message: "Logout failed" });
    res.clearCookie("mspos.sid");
    res.json({ message: "Logged out" });
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = profileSchema.parse(req.body);
  const exists = await Admin.findOne({ email: data.email.toLowerCase(), _id: { $ne: req.session.admin.id } });
  if (exists) throw new ApiError(409, "Email already in use");
  const admin = await Admin.findByIdAndUpdate(
    req.session.admin.id,
    { name: data.name, email: data.email.toLowerCase() },
    { new: true, runValidators: true }
  );
  setSession(req, admin);
  res.json({ admin: admin.toSafeJSON() });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = passwordSchema.parse(req.body);
  const admin = await Admin.findById(req.session.admin.id);
  if (!admin) throw new ApiError(401, "Session expired");
  const ok = await admin.comparePassword(currentPassword);
  if (!ok) throw new ApiError(400, "Current password is incorrect");
  admin.passwordHash = await bcrypt.hash(newPassword, 12);
  await admin.save();
  res.json({ message: "Password updated" });
});
