import bcrypt from "bcrypt";
import Admin from "../models/Admin.js";

const ALLOWED_ROLES = ["admin", "manager", "cashier"];

export async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "Store Admin";
  const role = ALLOWED_ROLES.includes((process.env.ADMIN_ROLE || "admin").toLowerCase())
    ? (process.env.ADMIN_ROLE || "admin").toLowerCase()
    : "admin";

  if (!email || !password) {
    console.warn("Admin seed skipped: ADMIN_EMAIL/ADMIN_PASSWORD not set.");
    return;
  }

  const existing = await Admin.findOne({ email });
  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 12);
    await Admin.create({ name, email, passwordHash, role });
    console.log(`Default admin seeded: ${email} (${role})`);
    return;
  }

  let changed = false;
  if (!existing.name && name) { existing.name = name; changed = true; }
  if (!existing.role) { existing.role = role; changed = true; }
  const samePassword = await bcrypt.compare(password, existing.passwordHash).catch(() => false);
  if (!samePassword) {
    existing.passwordHash = await bcrypt.hash(password, 12);
    changed = true;
    console.log(`Admin password synced from env: ${email}`);
  }
  if (changed) await existing.save();
  else console.log("Admin account exists.");
}
