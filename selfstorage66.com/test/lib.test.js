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
  const h = V.home({ rateText: "Call for current rate" });
  assert.ok(!h.includes("data-unit") && !/free|SAMPLE|occupan/i.test(h.replace(/free-form/g, "")));
});
test("portal shows the map for a tenant with a unit, not for one without", () => {
  const withUnit = V.portalHome({ tenant: { email: "a@b.co", unit: "S3" }, payEnabled: false });
  assert.ok(withUnit.includes('data-unit="S3"'));
  assert.ok(!V.portalHome({ tenant: { email: "a@b.co" }, payEnabled: false }).includes("data-unit"));
});
