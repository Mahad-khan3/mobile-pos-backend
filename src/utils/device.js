export function isValidImei(imei) {
  if (!/^\d{15}$/.test(String(imei || ""))) return false;
  const digits = String(imei).split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === digits[14];
}

export function normalizeImei(v) {
  return String(v || "").replace(/\D/g, "").slice(0, 15);
}

export function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
