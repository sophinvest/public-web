// Pure helpers for SelfStorage66 (SOP-12422): password hashing, signed sessions, booking validation, Stripe signature check.
const crypto = require("crypto");

function hashPassword(pw, salt = crypto.randomBytes(16).toString("hex")) {
  const h = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${h}`;
}
function verifyPassword(pw, stored) {
  const [alg, salt, h] = String(stored || "").split("$");
  if (alg !== "scrypt" || !salt || !h) return false;
  const a = Buffer.from(crypto.scryptSync(String(pw), salt, 64).toString("hex"));
  const b = Buffer.from(h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}
function makeSession(email, secret, ttlMs = 8 * 3600e3, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ e: email, x: now + ttlMs })).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}
function readSession(token, secret, now = Date.now()) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const good = sign(body, secret);
  if (Buffer.byteLength(sig) !== Buffer.byteLength(good) || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.x > now ? p.e : null;
  } catch { return null; }
}
function validateBooking(b) {
  const errors = {};
  const s = (k) => String(b?.[k] ?? "").trim();
  if (s("name").length < 2) errors.name = "Please enter your name.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s("email"))) errors.email = "Please enter a valid email address.";
  if (s("phone").replace(/\D/g, "").length < 10) errors.phone = "Please enter a phone number with area code.";
  const d = s("moveIn");
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) errors.moveIn = "Use the date picker.";
  return { ok: Object.keys(errors).length === 0, errors, value: { name: s("name"), email: s("email"), phone: s("phone"), moveIn: d, unitSize: "10x20", notes: s("notes").slice(0, 1000) } };
}
// Stripe webhook: header "t=...,v1=..." signed over `${t}.${rawBody}` with HMAC-SHA256.
function verifyStripeSignature(raw, header, secret, now = Date.now(), tolerance = 300) {
  const parts = Object.fromEntries(String(header || "").split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(now / 1000 - Number(parts.t)) > tolerance) return false;
  const exp = sign(`${parts.t}.${raw}`, secret);
  return exp.length === parts.v1.length && crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(parts.v1));
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
module.exports = { hashPassword, verifyPassword, makeSession, readSession, validateBooking, verifyStripeSignature, sign, esc };
