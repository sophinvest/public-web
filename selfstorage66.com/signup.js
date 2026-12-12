// Online self sign-up for Edgewood storage (SOP-12980), site side.
// The site never touches the property records: it calls the admin sign-up routes with a shared secret.
// The tenant picks a free unit on the map AFTER entering their details (SOP-12993); free/rented is shown only on that
// screen. The unit number of the signed lease comes back from admin and is stored only once the lease is signed.
const L = require("./lib");

// off  = the public "Rent online" path does not exist (the live setting until Jean turns payment on)
// test = reachable, payment step is skipped and marked "payment skipped (test)"
// live = payment is taken first; refused until online payment is switched on
const MODES = ["off", "test", "live"];
const mode = (env = process.env) => (MODES.includes(env.SELF_SIGNUP_MODE) ? env.SELF_SIGNUP_MODE : "off");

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

// Payment step. Real payment does not exist yet (no processor, SOP-12977), so this is a switched-off placeholder.
// In test mode it is skipped and marked. In live mode it refuses, so nobody gets a unit without paying.
function paymentStep(m, payEnabled) {
  if (m === "test") return { ok: true, payment: "skipped_test", label: "Payment skipped (test)" };
  if (m === "live" && payEnabled) {
    // PLACEHOLDER: when a processor is connected, create the checkout here and continue only after the signed
    // "paid" webhook. Until then live mode refuses rather than hand out a unit unpaid.
    return { ok: false, reason: "Online payment is being connected. Please call 505-375-3883 to rent a unit." };
  }
  return { ok: false, reason: "Online payment is not switched on yet. Please call 505-375-3883 to rent a unit." };
}

function adminClient(env = process.env, fetchImpl = fetch) {
  const base = (env.ADMIN_BASE_URL || "https://admin.sophinvest.com").replace(/\/+$/, "");
  const secret = env.STORAGE_SIGNUP_SECRET || "";
  const call = async (method, path, body) => {
    if (!secret) return { ok: false, status: 503, json: { error: "not configured" } };
    const r = await fetchImpl(base + path, {
      method, headers: { "x-storage-signup-secret": secret, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000),
    });
    let json = {}; try { json = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, json };
  };
  return {
    begin: (b) => call("POST", "/api/storage-signup", b),
    units: () => call("GET", "/api/storage-signup/units"),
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

module.exports = { freeUnitMap, PICK_WINDOW_MS, mode, validateSignup, paymentStep, adminClient, UUID };
