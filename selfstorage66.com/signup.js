// Online self sign-up for Edgewood storage (SOP-12980), site side.
// The site never touches the property records: it calls the admin sign-up routes with a shared secret.
// The tenant picks a free unit on the map AFTER entering their details (SOP-12993); free/rented is shown only on that
// screen. The unit number of the signed lease comes back from admin and is stored only once the lease is signed.
const L = require("./lib");

// Live payment is a separate integration (SOP-12977). Stripe rent-collection keys do not enable signup.
const paymentVendorConfigured = () => false;
function mode(env = process.env) {
  if (env.SELF_SIGNUP_MODE === "live") return paymentVendorConfigured() ? "live" : "off";
  if (env.SELF_SIGNUP_MODE !== "test" || env.NODE_ENV === "production") return "off";
  let host; try { host = new URL(env.PUBLIC_BASE_URL).hostname; } catch { return "off"; }
  const until = Date.parse(env.SELF_SIGNUP_TEST_UNTIL);
  return ["localhost", "127.0.0.1"].includes(host) && until > Date.now() && until <= Date.now() + 2 * 3600e3 ? "test" : "off";
}
const paymentComplete = (sg) => !!sg?.paymentToken && sg.paymentExpires > Date.now() && sg.payment === "completed_test";

function validateSignup(b) {
  const errors = {};
  const s = (k) => String(b?.[k] ?? "").trim().replace(/\s+/g, " ");
  if (s("name").length < 2) errors.name = "Please enter your full name.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s("email"))) errors.email = "Please enter a valid email address.";
  if (s("phone").replace(/\D/g, "").length < 10) errors.phone = "Please enter a phone number with area code.";
  if (s("street").length < 4) errors.street = "Please enter your street address.";
  if (s("city").length < 2) errors.city = "Please enter your city.";
  if (!/^[A-Za-z]{2}$/.test(s("state"))) errors.state = "Use the two-letter state, for example NM.";
  if (!/^\d{5}$/.test(s("zip"))) errors.zip = "Use a five-digit ZIP code.";
  if (s("items").length < 3) errors.items = "Please say what you will store.";
  const pw = String(b?.password ?? "");
  if (pw.length < 8) errors.password = "Use at least 8 characters.";
  else if (pw !== String(b?.password2 ?? "")) errors.password2 = "The two passwords do not match.";
  const d = s("moveIn");
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) errors.moveIn = "Use the date picker.";
  const value = {
    name: s("name"), email: s("email").toLowerCase(), phone: s("phone"),
    address: `${s("street")}, ${s("city")}, ${s("state").toUpperCase()} ${s("zip")}`,
    itemsStored: s("items").slice(0, 200), startDate: d || undefined, password: pw,
  };
  return { ok: Object.keys(errors).length === 0, errors, value };
}

// A test still has an explicit payment screen and requires admin confirmation before any map request.
function paymentStep(m) {
  if (m === "test") return { ok: true, payment: "completed_test", label: "Payment completed (test — no charge)" };
  return { ok: false, reason: "Online payment is not connected yet. Please call 505-375-3883 to rent a unit." };
}

function adminClient(env = process.env, fetchImpl = fetch) {
  const base = (env.ADMIN_BASE_URL || "https://admin.sophinvest.com").replace(/\/+$/, "");
  const secret = env.STORAGE_SIGNUP_SECRET || env.ADMIN_SECRET || "";
  const call = async (method, path, body, paymentToken, adminOnly = false) => {
    if (!secret) return { ok: false, status: 503, json: { error: "not configured" } };
    const r = await fetchImpl(base + path, {
      method, headers: { [env.STORAGE_SIGNUP_SECRET && !adminOnly ? "x-storage-signup-secret" : "x-admin-secret"]: adminOnly ? env.ADMIN_SECRET : secret, "content-type": "application/json", ...(paymentToken ? { "x-storage-payment-token": paymentToken } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000),
    });
    let json = {}; try { json = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, json };
  };
  return {
    begin: (b) => call("POST", "/api/storage-signup", b),
    units: (token) => call("GET", "/api/storage-signup/units", null, token),
    testPayment: (b) => env.ADMIN_SECRET ? call("POST", "/api/storage-signup", { ...b, action: "test_payment", test: true }, null, true) : Promise.resolve({ ok: false, status: 503, json: {} }),
    status: (id) => call("GET", `/api/storage-signup/${encodeURIComponent(id)}`),
    cancel: (id) => call("DELETE", `/api/storage-signup/${encodeURIComponent(id)}`),
    configured: !!secret,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The free-unit answer as the picking map needs it: label S<n> -> admin unit id. null when the list cannot be used.
function freeUnitMap(resp) {
  if (!resp || !resp.ok || !Array.isArray(resp.json?.units)) return null;
  const m = {};
  for (const u of resp.json.units) if (u && /^S\d{1,2}$/.test(u.label) && UUID.test(u.id)) m[u.label] = u.id;
  return m;
}
const PICK_WINDOW_MS = 2 * 3600e3; // details entered but no unit picked yet: the pick screen stays valid this long

module.exports = { freeUnitMap, PICK_WINDOW_MS, mode, paymentComplete, paymentVendorConfigured, validateSignup, paymentStep, adminClient, UUID };
