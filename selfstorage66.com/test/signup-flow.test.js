const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

test('details → payment → S2 → signing → portal, with unpaid and cross-browser gates', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ss66-flow-'));
  Object.assign(process.env, { DATA_DIR: data, SELF_SIGNUP_MODE: 'test', NODE_ENV: 'test', PUBLIC_BASE_URL: 'http://127.0.0.1:3100',
    SELF_SIGNUP_TEST_UNTIL: new Date(Date.now() + 3600e3).toISOString(), ADMIN_SECRET: 'harness-admin', STORAGE_SIGNUP_SECRET: 'harness-site' });
  let unitsRead = 0, paid = false, held = false, signed = false;
  const uid = '11111111-1111-4111-8111-111111111111';
  const fetchOriginal = global.fetch;
  global.fetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : {};
    let json;
    if (body.action === 'test_payment') { paid = true; json = { paymentToken: 'test-receipt', expires: Date.now() + 3600e3 }; }
    else if (url.endsWith('/units')) {
      assert.ok(paid); assert.equal(init.headers['x-storage-payment-token'], 'test-receipt'); unitsRead++;
      json = { units: [{ id: uid, label: 'S2' }] };
    } else if (init.method === 'POST') {
      assert.ok(paid); assert.equal(body.paymentToken, 'test-receipt'); assert.equal(body.unitId, uid); held = true;
      json = { signupId: uid };
    } else { json = signed ? { state: 'signed', unit: 'S2', monthlyRent: 149, firstPayment: 199 } : { state: 'awaiting_signature', embedUrl: 'https://sign.example/embed/sign/test', signingUrl: 'https://sign.example/sign/test', holdUntil: new Date(Date.now() + 3600e3).toISOString() }; }
    return { ok: true, status: 200, json: async () => json };
  };
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const request = (route, method = 'GET', body, cookie) => new Promise((resolve, reject) => {
    const q = http.request({ hostname: '127.0.0.1', port: server.address().port, path: route, method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) } }, r => {
      let text = ''; r.on('data', d => text += d); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, text }));
    }); q.on('error', reject); q.end(body ? new URLSearchParams(body).toString() : undefined);
  });
  try {
    let r = await request('/rent', 'POST', { name: 'Local Test', email: 'local@example.com', phone: '5055550100', street: '1 Main Street', city: 'Edgewood', state: 'NM', zip: '87015', items: 'Furniture', password: 'long-pass1', password2: 'long-pass1' });
    assert.equal(r.status, 303); assert.match(r.headers.location, /\/rent\/payment\//);
    const cookie = r.headers['set-cookie'][0].split(';')[0];
    const id = r.headers.location.split('/').pop();
    r = await request('/rent/pick/' + id, 'GET', null, cookie);
    assert.equal(r.status, 303); assert.match(r.headers.location, /payment/); assert.equal(unitsRead, 0); assert.ok(!r.text.includes('data-unit'));
    r = await request('/rent/pick/' + id, 'POST', {}, cookie);
    assert.equal(r.status, 303); assert.equal(held, false); assert.equal(unitsRead, 0);
    r = await request('/rent/payment/' + id, 'GET', null, cookie);
    assert.ok(r.text.includes('Complete test payment') && !r.text.includes('data-unit'));
    r = await request('/rent/payment/' + id, 'POST', {}, cookie); assert.equal(r.status, 303);
    r = await request('/rent/pick/' + id); assert.equal(r.status, 404); assert.equal(unitsRead, 0);
    r = await request('/rent/pick/' + id, 'GET', null, cookie); assert.ok(r.text.includes('Choose unit S2')); assert.equal(unitsRead, 1);
    r = await request('/rent/pick/' + id, 'POST', { unit: 'S2' }, cookie); assert.equal(held, true); assert.equal(r.status, 303);
    const portalCookie = r.headers['set-cookie'][0].split(';')[0];
    r = await request('/rent/sign/' + id, 'GET', null, cookie); assert.ok(r.text.includes('Sign your lease') && r.text.includes('iframe'));
    signed = true;
    r = await request('/rent/done/' + id, 'GET', null, cookie); assert.equal(r.status, 303);
    r = await request('/portal', 'GET', null, portalCookie); assert.ok(r.text.includes('S2') && r.text.includes('Put your own lock on unit S2'));
    process.env.SELF_SIGNUP_MODE = 'live';
    r = await request('/rent'); assert.equal(r.status, 404);
    process.env.SELF_SIGNUP_MODE = 'test'; process.env.NODE_ENV = 'production';
    r = await request('/rent'); assert.equal(r.status, 421); // production rejects the local test host
  } finally {
    global.fetch = fetchOriginal;
    await new Promise(r => server.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
