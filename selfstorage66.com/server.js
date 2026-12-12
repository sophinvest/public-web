// SelfStorage66.com (SOP-12422): booking-request page + tenant portal for Edgewood Center.
// Money rule: a payment is recorded ONLY after Stripe's signed webhook says the checkout was paid.
const express = require("express");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const L = require("./lib");
const V = require("./views");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const SESSION_SECRET = process.env.SESSION_SECRET || require("crypto").randomBytes(32).toString("hex"); // random = sessions reset on restart
const RATE = process.env.UNIT_RATE_10X20; // dollars/month, set only once Jean approves a rate
const rateText = RATE ? `$${Number(RATE).toFixed(2)} per month` : "Call for current rate";
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY, STRIPE_WH = process.env.STRIPE_WEBHOOK_SECRET;
const payEnabled = !!(STRIPE_KEY && STRIPE_WH);
const BASE = process.env.PUBLIC_BASE_URL || "https://selfstorage66.com";
fs.mkdirSync(DATA_DIR, { recursive: true });
const TENANTS = path.join(DATA_DIR, "tenants.json");
const loadTenants = () => { try { return JSON.parse(fs.readFileSync(TENANTS, "utf8")); } catch { return []; } };
const saveTenants = (t) => { fs.writeFileSync(TENANTS + ".tmp", JSON.stringify(t, null, 2)); fs.renameSync(TENANTS + ".tmp", TENANTS); };

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.get("/healthz", (_q, r) => r.send("ok"));
app.use("/assets", express.static(path.join(__dirname, "assets"), { maxAge: "7d", index: false }));

// Stripe webhook needs the raw body, so it is registered before the form parser.
app.post("/portal/stripe-webhook", express.raw({ type: "*/*", limit: "1mb" }), (req, res) => {
  if (!payEnabled) return res.status(404).end();
  const raw = req.body.toString("utf8");
  if (!L.verifyStripeSignature(raw, req.get("stripe-signature"), STRIPE_WH)) return res.status(400).send("bad signature");
  const ev = JSON.parse(raw);
  if (ev.type === "checkout.session.completed" && ev.data.object.payment_status === "paid") {
    const s = ev.data.object, email = s.client_reference_id;
    const tenants = loadTenants(), t = tenants.find((x) => x.email === email);
    if (t && !(t.payments || []).some((p) => p.ref === s.id)) {
      t.payments = [...(t.payments || []), { ref: s.id, date: new Date().toISOString().slice(0, 10), amountCents: s.amount_total, status: "Paid (card)" }];
      t.balanceCents = Math.max(0, (t.balanceCents || 0) - s.amount_total);
      saveTenants(tenants);
    }
  }
  res.json({ received: true });
});

app.use(express.urlencoded({ extended: false, limit: "20kb" }));
const cookie = (req, n) => (req.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === n)?.[1];
const who = (req) => L.readSession(cookie(req, "ss66"), SESSION_SECRET);

app.get("/", (_q, res) => res.send(V.home({ rateText })));

const hits = new Map();
const limited = (ip, max = 10) => { const now = Date.now(), a = (hits.get(ip) || []).filter((t) => now - t < 3600e3); a.push(now); hits.set(ip, a); return a.length > max; };

app.post("/book", async (req, res) => {
  if (limited(req.ip)) return res.status(429).send("Too many requests. Please call " + "505-375-3883.");
  if (req.body.website) return res.send(V.home({ rateText, result: "ok" })); // honeypot
  const v = L.validateBooking(req.body);
  if (!v.ok) return res.status(400).send(V.home({ rateText, errors: v.errors, values: req.body }));
  const rec = { ...v.value, at: new Date().toISOString() };
  try {
    const tx = nodemailer.createTransport(process.env.SMTP_HOST
      ? { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 25), secure: process.env.SMTP_SECURE === "true", auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined }
      : { host: "aspmx.l.google.com", port: 25, secure: false, tls: { rejectUnauthorized: false } });
    await tx.sendMail({
      from: process.env.MAIL_FROM || "SelfStorage66 <mail@sophinvest.com>", to: process.env.BOOKING_TO || "jean@sophinvest.com", replyTo: rec.email,
      subject: `Storage unit request: ${rec.name}`,
      text: `10x20 unit request from SelfStorage66.com\n\nName: ${rec.name}\nEmail: ${rec.email}\nPhone: ${rec.phone}\nMove-in: ${rec.moveIn || "-"}\nNotes: ${rec.notes || "-"}\nReceived: ${rec.at}`,
    });
    fs.appendFileSync(path.join(DATA_DIR, "booking-requests.jsonl"), JSON.stringify(rec) + "\n");
    res.send(V.home({ rateText, result: "ok" }));
  } catch (e) {
    console.error("booking mail failed:", e.message);
    res.status(502).send(V.home({ rateText, result: "fail", values: req.body }));
  }
});

app.get("/portal", (req, res) => {
  const email = who(req);
  const t = email && loadTenants().find((x) => x.email === email);
  if (!t) return res.send(V.portalLogin({}));
  res.send(V.portalHome({ tenant: t, payEnabled, flash: req.query.paid ? "Thank you. Your payment shows below once the card company confirms it." : "" }));
});
app.post("/portal/login", (req, res) => {
  if (limited("login:" + req.ip, 20)) return res.status(429).send(V.portalLogin({ error: "Too many attempts. Try again later." }));
  const email = String(req.body.email || "").trim().toLowerCase();
  const t = loadTenants().find((x) => x.email === email);
  const ok = L.verifyPassword(req.body.password, t ? t.passwordHash : L.hashPassword("x", "00")); // constant-ish work either way
  if (!t || !ok) return res.status(401).send(V.portalLogin({ error: "That email and password do not match." }));
  res.set("Set-Cookie", `ss66=${L.makeSession(email, SESSION_SECRET)}; HttpOnly;${req.secure ? " Secure;" : ""} SameSite=Lax; Path=/; Max-Age=28800`);
  res.redirect(303, "/portal");
});
app.post("/portal/logout", (_q, res) => { res.set("Set-Cookie", "ss66=; HttpOnly; Path=/; Max-Age=0"); res.redirect(303, "/portal"); });
app.post("/portal/pay", async (req, res) => {
  const email = who(req), t = email && loadTenants().find((x) => x.email === email);
  if (!t) return res.redirect(303, "/portal");
  if (!payEnabled || !(t.balanceCents > 0)) return res.redirect(303, "/portal");
  const body = new URLSearchParams({ mode: "payment", client_reference_id: email, customer_email: email,
    success_url: `${BASE}/portal?paid=1`, cancel_url: `${BASE}/portal`,
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(t.balanceCents),
    "line_items[0][price_data][product_data][name]": `Storage rent ${t.unit || ""}`.trim() });
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { Authorization: `Bearer ${STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" }, body });
  const j = await r.json();
  if (!r.ok || !j.url) return res.status(502).send(V.portalHome({ tenant: t, payEnabled, flash: "We could not start the payment. Nothing was charged. Please call 505-375-3883." }));
  res.redirect(303, j.url);
});

if (require.main === module) app.listen(process.env.PORT || 3000, () => console.log("selfstorage66 up", { payEnabled, rateText }));
module.exports = app;
