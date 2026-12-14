const test = require("node:test");
const assert = require("node:assert");
const L = require("../lib");

test("password round trip", () => {
  const h = L.hashPassword("pw-1");
  assert.ok(L.verifyPassword("pw-1", h));
  assert.ok(!L.verifyPassword("pw-2", h));
  assert.ok(!L.verifyPassword("x", "garbage"));
});
test("session signing and expiry", () => {
  const t = L.makeSession("a@b.co", "s", 1000, 5000);
  assert.strictEqual(L.readSession(t, "s", 5500), "a@b.co");
  assert.strictEqual(L.readSession(t, "s", 7000), null);
  assert.strictEqual(L.readSession(t, "other", 5500), null);
  assert.strictEqual(L.readSession(t.slice(0, -2) + "00", "s", 5500), null);
});
test("booking validation", () => {
  assert.ok(!L.validateBooking({}).ok);
  const r = L.validateBooking({ name: "Ann Lee", email: "a@b.co", phone: "505 555 1212", moveIn: "2026-12-20" });
  assert.ok(r.ok);
  assert.strictEqual(r.value.unitSize, "10x20");
  assert.ok(!L.validateBooking({ name: "Ann", email: "bad", phone: "1" }).ok);
});
test("stripe signature", () => {
  const raw = '{"a":1}', t = 1000;
  const v1 = L.sign(`${t}.${raw}`, "whsec");
  assert.ok(L.verifyStripeSignature(raw, `t=${t},v1=${v1}`, "whsec", 1000e3));
  assert.ok(!L.verifyStripeSignature(raw + " ", `t=${t},v1=${v1}`, "whsec", 1000e3));
  assert.ok(!L.verifyStripeSignature(raw, `t=${t},v1=${v1}`, "whsec", 9999e3));
});

// SOP-12979: the site map is tenant-only and highlights one unit.
const { siteMapSvg, unitNumber } = require("../sitemap");
const V = require("../views");
test("unitNumber accepts S5 / 5 / Unit 5 and rejects others", () => {
  assert.equal(unitNumber("S5"), 5); assert.equal(unitNumber(12), 12); assert.equal(unitNumber("Unit 7"), 7);
  assert.equal(unitNumber("A"), null); assert.equal(unitNumber("S21"), null); assert.equal(unitNumber(""), null);
});
test("map labels S1-S20 and A-E and highlights only the given unit", () => {
  const svg = siteMapSvg({ highlight: "S5" });
  for (let n = 1; n <= 20; n++) assert.ok(svg.includes(`data-unit="S${n}"`));
  assert.equal((svg.match(/stroke-width="3"/g) || []).length, 1);
});
test("public home page shows no map and no occupancy", () => {
  const h = V.home({ rateText: "$149 per month" });
  assert.ok(!h.includes("data-unit") && !/free|SAMPLE|occupan/i.test(h.replace(/free-form/g, "")));
});
test("portal shows the map for a tenant with a unit, not for one without", () => {
  const withUnit = V.portalHome({ tenant: { email: "a@b.co", unit: "S3" }, payEnabled: false });
  assert.ok(withUnit.includes('data-unit="S3"'));
  assert.ok(!V.portalHome({ tenant: { email: "a@b.co" }, payEnabled: false }).includes("data-unit"));
});

// SOP-12980: online self sign-up (site side).
const S = require("../signup");
test("sign-up fails closed in live mode and test mode cannot run in production or indefinitely", () => {
  const local = { SELF_SIGNUP_MODE: "test", PUBLIC_BASE_URL: "http://localhost:3100", SELF_SIGNUP_TEST_UNTIL: new Date(Date.now() + 3600e3).toISOString() };
  assert.equal(S.mode({}), "off");
  assert.equal(S.mode({ SELF_SIGNUP_MODE: "live", STRIPE_SECRET_KEY: "configured", STRIPE_WEBHOOK_SECRET: "configured" }), "off");
  assert.equal(S.mode(local), "test");
  assert.equal(S.mode({ ...local, NODE_ENV: "production" }), "off");
  assert.equal(S.mode({ ...local, PUBLIC_BASE_URL: "https://selfstorage66.com" }), "off");
  assert.equal(S.mode({ ...local, SELF_SIGNUP_TEST_UNTIL: "" }), "off");
  assert.equal(S.mode({ ...local, SELF_SIGNUP_TEST_UNTIL: new Date(Date.now() - 1).toISOString() }), "off");
  assert.equal(S.mode({ ...local, SELF_SIGNUP_TEST_UNTIL: new Date(Date.now() + 3 * 3600e3).toISOString() }), "off");
});
test("test payment is explicit; a plain paid flag never grants map access", () => {
  assert.equal(S.paymentStep("test").payment, "completed_test");
  assert.equal(S.paymentStep("live").ok, false);
  assert.equal(S.paymentComplete({ payment: "paid" }), false);
  assert.equal(S.paymentComplete({ payment: "completed_test", paymentToken: "receipt", paymentExpires: Date.now() + 10000 }), true);
  assert.equal(S.paymentComplete({ payment: "completed_test", paymentToken: "receipt", paymentExpires: Date.now() - 1 }), false);
  const html = V.paymentPage({ siteId: "x", mode: "test" });
  assert.ok(html.includes("Complete test payment") && html.includes("$199") && !html.includes("data-unit"));
});
test("sign-up validation", () => {
  const good = { name: "Ann Lee", email: "A@B.co", phone: "505 555 1212", street: "1 Main St", city: "Edgewood", state: "nm", zip: "87015", items: "Furniture", password: "longenough", password2: "longenough" };
  const r = S.validateSignup(good);
  assert.ok(r.ok); assert.equal(r.value.email, "a@b.co"); assert.equal(r.value.address, "1 Main St, Edgewood, NM 87015");
  assert.ok(!S.validateSignup({ ...good, password2: "different1" }).ok);
  assert.ok(!S.validateSignup({ ...good, password: "short", password2: "short" }).ok);
  assert.ok(!S.validateSignup({ ...good, zip: "1" }).ok);
  assert.ok(!S.validateSignup({ ...good, state: "New Mexico" }).ok);
});
test("admin client sends the secret header and never calls without one", async () => {
  const seen = [];
  const f = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({ state: "signed" }) }; };
  const c = S.adminClient({ ADMIN_BASE_URL: "https://admin.example/", STORAGE_SIGNUP_SECRET: "s3cret" }, f);
  await c.status("abc");
  assert.equal(seen[0].url, "https://admin.example/api/storage-signup/abc");
  assert.equal(seen[0].init.headers["x-storage-signup-secret"], "s3cret");
  const none = S.adminClient({}, f); const r = await none.begin({});
  assert.equal(r.status, 503); assert.equal(seen.length, 1);
});

// The unit number must never be on a page before the lease is signed.
test("portal and sign pages never show a unit before signing", () => {
  const pend = V.portalHome({ tenant: { email: "a@b.co", name: "A", unit: null, pendingSignupId: "11111111-1111-4111-8111-111111111111", balanceCents: 0, payments: [] }, payEnabled: false, flash: "" });
  assert.ok(/Continue signing/.test(pend)); assert.ok(!/data-unit/.test(pend)); assert.ok(!/Move-in/.test(pend));
  const sign = V.signPage({ siteId: "x", embedUrl: "https://sign.example/embed/sign/t", signingUrl: "https://sign.example/sign/t", holdUntil: "soon", mode: "test" });
  assert.ok(!/\bS\d{1,2}\b/.test(sign.replace(/S1-S20/g, "")));
  const done = V.portalHome({ tenant: { email: "a@b.co", name: "A", unit: "S4", rentCents: 14900, balanceCents: 0, payments: [] }, payEnabled: false, flash: "" });
  assert.ok(/data-unit="S4"/.test(done)); assert.ok(/Move-in/.test(done));
});

// SOP-12991/SOP-13127: approved rental copy does not enable sign-up or payment.
test("home page keeps sign-up links and payment display gated with approved rental copy", () => {
  const off = V.home({ rateText: "x" });
  assert.ok(!off.includes("Pay rent online") && off.includes("Rent a unit online") && off.includes("Log in to see your unit and balance") && off.includes('href="#request"'));
  const live = V.home({ rateText: "x", signupOn: true, payEnabled: true });
  assert.ok(live.includes("Rent online, any time.") && live.includes("Pay rent online") && live.includes('href="/rent"'));
  assert.ok(V.home({ rateText: "x", signupOn: true }).includes("Rent online") && !V.home({ rateText: "x", signupOn: true }).includes("Pay rent online"));
});
test("price and favicon are on every page (SOP-12994)", () => {
  const pages = [V.home({ rateText: "$149 per month" }), V.portalLogin({}), V.rentMessage({ title: "t", message: "m" })];
  for (const p of pages) assert.ok(p.includes('href="/favicon.ico"') && p.includes("apple-touch-icon") && p.includes("favicon.svg"));
  assert.ok(pages[0].includes("$149 per month") && pages[0].includes("$50 one-time cleaning deposit") && !pages[0].includes("Call for current rate"));
});

// SOP-12993: the tenant picks a free unit on the map, inside the sign-up flow only.
test("picking map: free units are buttons, rented units are not", () => {
  const occupancy = {}; for (let n = 1; n <= 20; n++) occupancy[n] = n === 2 || n === 11 ? "free" : "rented";
  const svg = siteMapSvg({ occupancy, pick: true });
  assert.equal((svg.match(/class="pick"/g) || []).length, 2);
  assert.ok(svg.includes('aria-label="Choose unit S2"') && !svg.includes('aria-label="Choose unit S3"'));
  assert.ok(!siteMapSvg({ occupancy }).includes('class="pick"'), "no buttons unless pick is requested");
});
test("freeUnitMap keeps only well-formed free units, null when the list is unusable", () => {
  const id = "3f2b6c1e-8d4a-4b7e-9c21-0a1b2c3d4e5f";
  assert.deepEqual(S.freeUnitMap({ ok: true, json: { units: [{ id, label: "S2" }, { id: "bad", label: "S3" }, { id, label: "X" }] } }), { S2: id });
  assert.equal(S.freeUnitMap({ ok: false, json: {} }), null); assert.equal(S.freeUnitMap(null), null);
});
test("pick page: free/rented shown only there; fallback offers automatic assignment", () => {
  const id = "3f2b6c1e-8d4a-4b7e-9c21-0a1b2c3d4e5f";
  const withMap = V.pickPage({ siteId: "x", free: { S2: id }, mode: "test" });
  assert.ok(withMap.includes('class="pick"') && withMap.includes('name="unit"'));
  const fallback = V.pickPage({ siteId: "x", free: null, mode: "live" });
  assert.ok(!fallback.includes("data-unit") && fallback.includes("Choose a unit for me"));
  assert.ok(!V.rentPage({ mode: "test", rateText: "x" }).includes("data-unit"), "the details page shows no map");
  assert.ok(V.pickPage({ siteId: "x", free: { S2: id }, mode: "live", error: "That unit was just taken. Please pick another." }).includes("just taken"));
});
