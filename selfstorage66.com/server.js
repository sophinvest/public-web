// SelfStorage66.com (SOP-12422): booking-request page + tenant portal for Edgewood Center.
// Money rule: a payment is recorded ONLY after Stripe's signed webhook says the checkout was paid.
const express = require("express");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const L = require("./lib");
const V = require("./views");
const S = require("./signup");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const SESSION_SECRET = process.env.SESSION_SECRET || require("crypto").randomBytes(32).toString("hex"); // random = sessions reset on restart
// One shared price (Jean, SOP-12994): $149/month + $50 one-time cleaning deposit, 6-month first term then month to month.
// The public site cannot read the admin setting STORAGE_SIGNUP_RENT, so this is the single constant; UNIT_RATE_10X20 may override it.
const RATE = Number(process.env.UNIT_RATE_10X20 || process.env.STORAGE_SIGNUP_RENT) || 149;
const rateText = `$${RATE} per month`;
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY, STRIPE_WH = process.env.STRIPE_WEBHOOK_SECRET;
const payEnabled = !!(STRIPE_KEY && STRIPE_WH);
// What the home page may promise comes from the real switches, never from fixed wording (SOP-12991).
const homeFlags = () => ({ signupOn: S.mode() !== "off", payEnabled });
const BASE = process.env.PUBLIC_BASE_URL || "https://selfstorage66.com";
fs.mkdirSync(DATA_DIR, { recursive: true });
const TENANTS = path.join(DATA_DIR, "tenants.json");
const loadTenants = () => { try { return JSON.parse(fs.readFileSync(TENANTS, "utf8")); } catch { return []; } };
const saveTenants = (t) => { fs.writeFileSync(TENANTS + ".tmp", JSON.stringify(t, null, 2)); fs.renameSync(TENANTS + ".tmp", TENANTS); };

const SIGNUPS = path.join(DATA_DIR, "signups.json");
const loadSignups = () => { try { return JSON.parse(fs.readFileSync(SIGNUPS, "utf8")); } catch { return []; } };
const saveSignups = (s) => { fs.writeFileSync(SIGNUPS + ".tmp", JSON.stringify(s, null, 2)); fs.renameSync(SIGNUPS + ".tmp", SIGNUPS); };
const admin = S.adminClient();

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.get("/healthz", (_q, r) => r.send("ok"));
const ICONS = { "/favicon.ico": "favicon.ico", "/favicon.svg": "favicon.svg", "/favicon-32.png": "favicon-32.png", "/apple-touch-icon.png": "apple-touch-icon.png" };
for (const [route, file] of Object.entries(ICONS)) app.get(route, (_q, res) => res.sendFile(path.join(__dirname, "assets", file), { maxAge: "7d" }));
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

app.get("/", (_q, res) => res.send(V.home({ rateText, ...homeFlags() })));

const hits = new Map();
const limited = (ip, max = 10) => { const now = Date.now(), a = (hits.get(ip) || []).filter((t) => now - t < 3600e3); a.push(now); hits.set(ip, a); return a.length > max; };

app.post("/book", async (req, res) => {
  if (limited(req.ip)) return res.status(429).send("Too many requests. Please call " + "505-375-3883.");
  if (req.body.website) return res.send(V.home({ rateText, result: "ok", ...homeFlags() })); // honeypot
  const v = L.validateBooking(req.body);
  if (!v.ok) return res.status(400).send(V.home({ rateText, errors: v.errors, values: req.body, ...homeFlags() }));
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
    res.send(V.home({ rateText, result: "ok", ...homeFlags() }));
  } catch (e) {
    console.error("booking mail failed:", e.message);
    res.status(502).send(V.home({ rateText, result: "fail", values: req.body, ...homeFlags() }));
  }
});


// ── Online self sign-up (SOP-12980) ─────────────────────────────────────────────
// Off by default. The live site keeps the request form until Jean turns it on (SELF_SIGNUP_MODE=live, which also needs payment).
const signupOn = (req, res, next) => (S.mode() === "off" ? res.status(404).send(V.page("Not found", `<div class="wrap"><h1>Page not found</h1><p><a href="/">Back to the home page</a></p></div>`)) : next());
const setSession = (req, res, email) => res.set("Set-Cookie", `ss66=${L.makeSession(email, SESSION_SECRET)}; HttpOnly;${req.secure ? " Secure;" : ""} SameSite=Lax; Path=/; Max-Age=28800`);

app.get("/rent", signupOn, (_q, res) => res.send(V.rentPage({ mode: S.mode(), rateText })));

app.post("/rent", signupOn, async (req, res) => {
  const m = S.mode();
  if (limited("rent:" + req.ip, 12)) return res.status(429).send(V.rentMessage({ title: "Too many tries", message: "Please wait a little and try again, or call 505-375-3883." }));
  if (req.body.website) return res.redirect(303, "/rent");
  const v = S.validateSignup(req.body);
  if (!v.ok) return res.status(400).send(V.rentPage({ mode: m, errors: v.errors, values: req.body, rateText }));
  const tenants = loadTenants();
  if (tenants.some((x) => x.email === v.value.email)) {
    return res.status(409).send(V.rentPage({ mode: m, errors: { email: "That email already has a tenant login. Log in at the tenant portal." }, values: req.body, rateText }));
  }
  if (!admin.configured) return res.status(503).send(V.rentMessage({ title: "Online rental is not open yet", message: "Please call 505-375-3883 to rent a unit." }));
  // Details are kept (password only as a hash) until the tenant picks a unit; no unit is held and no login exists yet (SOP-12993).
  const siteId = require("crypto").randomUUID();
  const { password, ...details } = v.value;
  saveSignups([...loadSignups().filter((x) => Date.now() - Date.parse(x.at) < 24 * 3600e3 || x.adminId), { id: siteId, stage: "payment", email: v.value.email, details,
    passwordHash: L.hashPassword(password), at: new Date().toISOString() }]);
  // This cookie binds all subsequent steps to the browser that entered the details.
  res.set("Set-Cookie", `ss66signup=${L.makeSession(siteId, SESSION_SECRET)}; HttpOnly;${req.secure ? " Secure;" : ""} SameSite=Lax; Path=/rent; Max-Age=7200`);
  res.redirect(303, `/rent/payment/${siteId}`);
});

const ownsSignup = (req, sg) => sg && L.readSession(cookie(req, "ss66signup"), SESSION_SECRET) === sg.id;
const paymentInput = (sg) => ({ ...sg.details, test: S.mode() === "test", returnUrl: `${BASE}/rent/done/${sg.id}` });
app.get("/rent/payment/:id", signupOn, (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).end();
  if (S.paymentComplete(sg)) return res.redirect(303, `/rent/pick/${sg.id}`);
  res.set("Cache-Control", "no-store").send(V.paymentPage({ siteId: sg.id, mode: S.mode() }));
});
app.post("/rent/payment/:id", signupOn, async (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).end();
  if (S.paymentComplete(sg)) return res.redirect(303, `/rent/pick/${sg.id}`);
  if (sg.stage !== "payment" || Date.now() - Date.parse(sg.at) >= S.PICK_WINDOW_MS) return pickGone(res);
  const pay = S.paymentStep(S.mode());
  if (!pay.ok) return res.status(503).send(V.rentMessage({ title: "Payment unavailable", message: pay.reason }));
  const r = await admin.testPayment(paymentInput(sg)).catch(() => null);
  if (!r?.ok || !r.json.paymentToken) return res.status(503).send(V.rentMessage({ title: "Payment unavailable", message: "Test payment could not be confirmed. No unit availability has been loaded." }));
  saveSignups(loadSignups().map((x) => x.id === sg.id ? { ...x, stage: "pick", payment: pay.payment, label: pay.label, paymentToken: r.json.paymentToken, paymentExpires: r.json.expires } : x));
  res.redirect(303, `/rent/pick/${sg.id}`);
});

const pickable = (sg) => sg && S.paymentComplete(sg) && sg.stage === "pick" && Date.now() - Date.parse(sg.at) < S.PICK_WINDOW_MS;
const pickGone = (res) => res.status(410).send(V.rentMessage({ title: "This sign-up has timed out", message: "Please start again. Nothing was charged and no unit is held.", link: { href: "/rent", text: "Start again" } }));

// Pick screen: the only place free/rented units are shown, reached only after the details were entered.
app.get("/rent/pick/:id", signupOn, async (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).send(V.rentMessage({ title: "Not found", message: "We could not find that sign-up." }));
  if (!S.paymentComplete(sg) && !sg.adminId) return res.redirect(303, `/rent/payment/${sg.id}`);
  if (!pickable(sg)) return sg.adminId ? res.redirect(303, `/rent/sign/${sg.id}`) : pickGone(res);
  const free = S.freeUnitMap(await admin.units(sg.paymentToken).catch(() => null));
  res.set("Cache-Control", "no-store").send(V.pickPage({ siteId: sg.id, free, mode: S.mode(), error: req.query.taken ? "That unit was just taken. Please pick another." : "" }));
});

app.post("/rent/pick/:id", signupOn, async (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).send(V.rentMessage({ title: "Not found", message: "We could not find that sign-up." }));
  if (!S.paymentComplete(sg) && !sg.adminId) return res.redirect(303, `/rent/payment/${sg.id}`);
  if (!pickable(sg)) return sg.adminId ? res.redirect(303, `/rent/sign/${sg.id}`) : pickGone(res);
  if (limited("pick:" + req.ip, 40)) return res.status(429).send(V.rentMessage({ title: "Too many tries", message: "Please wait a little and try again, or call 505-375-3883." }));
  const label = String(req.body.unit || "").trim().toUpperCase();
  let unitId;
  if (label) {
    // The chosen unit must be free right now; the admin check inside its locked transaction is the final word.
    const free = S.freeUnitMap(await admin.units(sg.paymentToken).catch(() => null));
    unitId = free && free[label];
    if (free && !unitId) return res.redirect(303, `/rent/pick/${sg.id}?taken=1`);
    // map list unavailable: fall through to automatic assignment
  }
  const tenants = loadTenants();
  if (tenants.some((x) => x.email === sg.email)) return res.status(409).send(V.rentMessage({ title: "You already have a login", message: "That email already has a tenant login. Log in at the tenant portal.", link: { href: "/portal", text: "Tenant portal" } }));
  const d = sg.details, m = S.mode();
  const r = await admin.begin({
    name: d.name, email: d.email, phone: d.phone, address: d.address, itemsStored: d.itemsStored,
    startDate: d.startDate, paymentToken: sg.paymentToken, test: m === "test", returnUrl: `${BASE}/rent/done/${sg.id}`, ...(unitId ? { unitId } : {}),
  });
  if (!r.ok) {
    if (r.json?.code === "unit_taken") return res.redirect(303, `/rent/pick/${sg.id}?taken=1`);
    console.error("sign-up begin failed:", r.status, JSON.stringify(r.json));
    const msg = r.json?.code === "no_unit_available" ? "We have no unit free right now. Please call 505-375-3883." : "We could not prepare your lease. No unit is held. If a payment was taken, please call 505-375-3883 for a refund.";
    return res.status(r.status === 409 ? 409 : 502).send(V.rentMessage({ title: "We could not start your rental", message: msg + (m === "test" ? ` [test mode detail: admin answered ${r.status} ${r.json?.code || ""}]` : "") }));
  }
  // The login exists now; the portal shows no unit until the signed lease comes back.
  tenants.push({ email: sg.email, name: d.name, phone: d.phone, unit: null, rentCents: null, balanceCents: 0,
    passwordHash: sg.passwordHash, payments: [], pendingSignupId: sg.id });
  saveTenants(tenants);
  saveSignups(loadSignups().map((x) => (x.id === sg.id ? { id: sg.id, adminId: r.json.signupId, email: sg.email, payment: sg.payment, label: sg.label, at: new Date().toISOString() } : x)));
  setSession(req, res, sg.email);
  res.redirect(303, `/rent/sign/${sg.id}`);
});

const findSignup = (id) => (S.UUID.test(id) ? loadSignups().find((x) => x.id === id) : null);

app.get("/rent/sign/:id", signupOn, async (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).send(V.rentMessage({ title: "Not found", message: "We could not find that sign-up." }));
  if (!sg.adminId) return res.redirect(303, `/rent/pick/${sg.id}`);
  const st = await admin.status(sg.adminId);
  const s = st.json || {};
  if (s.state === "signed") return res.redirect(303, `/rent/done/${sg.id}`);
  if (s.state === "awaiting_signature" && s.embedUrl) return res.send(V.signPage({ siteId: sg.id, embedUrl: s.embedUrl, signingUrl: s.signingUrl, holdUntil: new Date(s.holdUntil).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" }) + " Mountain time", mode: S.mode() }));
  if (s.state === "expired" || s.state === "declined" || s.state === "not_found") {
    return res.send(V.rentMessage({ title: "Your hold has ended", message: "The unit was released because the lease was not signed in time. A test payment needs no refund. Any real payment is flagged for a refund. You can start again.", link: { href: "/rent", text: "Start again" } }));
  }
  res.status(502).send(V.rentMessage({ title: "One moment", message: "We could not check your lease just now. Please refresh in a few seconds." }));
});

// The signing screen sends the tenant here when they finish. The lease may take a few seconds to come back complete.
app.get("/rent/done/:id", signupOn, async (req, res) => {
  const sg = findSignup(req.params.id);
  if (!ownsSignup(req, sg)) return res.status(404).send(V.rentMessage({ title: "Not found", message: "We could not find that sign-up." }));
  if (!sg.adminId) return res.redirect(303, `/rent/pick/${sg.id}`);
  let s = {};
  for (let i = 0; i < 8; i++) {
    s = (await admin.status(sg.adminId)).json || {};
    if (s.state === "signed" || s.state === "expired" || s.state === "declined") break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (s.state !== "signed") {
    if (s.state === "awaiting_signature") return res.redirect(303, `/rent/sign/${sg.id}`);
    return res.send(V.rentMessage({ title: "We have not received your signed lease", message: "If you finished signing, wait a minute and refresh this page. Otherwise your hold may have ended.", link: { href: `/rent/done/${sg.id}`, text: "Refresh" } }));
  }
  const tenants = loadTenants(), t = tenants.find((x) => x.email === sg.email);
  if (t && !t.unit) {
    t.unit = s.unit; t.rentCents = Math.round((s.monthlyRent ?? 0) * 100); t.balanceCents = 0; delete t.pendingSignupId;
    t.payments = [...(t.payments || []), { ref: "signup-" + sg.id, date: new Date().toISOString().slice(0, 10), amountCents: Math.round((s.firstPayment ?? 0) * 100), status: sg.label || "Paid" }];
    saveTenants(tenants);
  }
  if (t) setSession(req, res, t.email);
  res.redirect(303, "/portal");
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

if (require.main === module) app.listen(process.env.PORT || 3000, process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1", () => console.log("selfstorage66 up", { payEnabled, rateText }));
module.exports = app;
