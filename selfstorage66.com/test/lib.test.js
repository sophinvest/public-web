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
