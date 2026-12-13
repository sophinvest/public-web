const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const fs = require('node:fs');
const P = require('../tenant-portal');
const L = require('../lib');
const V = require('../tenant-views');
const storage = 'selfstorage66.com', general = 'tenant.sophinvest.com';
function harness(callAdmin, env = { NODE_ENV: 'production', STORAGE_SIGNUP_SECRET: 'test-bridge' }) {
  const app = express();
  const tenants = [{ email: 'legacy@example.com', name: 'Legacy', unit: 'S3', passwordHash: L.hashPassword('legacy-password') }];
  P.install(app, { env, secret: 'local-session-secret', loadTenants: () => tenants,
    who: req => L.readSession((req.headers.cookie || '').match(/ss66=([^;]+)/)?.[1], 'legacy'),
    setLegacySession: (_req, res, email) => res.append('Set-Cookie', 'ss66=' + L.makeSession(email, 'legacy') + '; HttpOnly; Secure; Path=/'), payEnabled: false, callAdmin: async body => {
      const r = await callAdmin(body);
      if (r.status === 200 && r.json.ok && ['login','overview'].includes(body.action) && !Object.hasOwn(r.json,'portals')) {
        r.json.portals = [{host: general,name:'Sophinvest',units: rows.map(row=>({leaseId:row.id,unitLabel:row.unitLabel,propertyAddress:row.propertyAddress}))}];
      }
      return r;
    } });
  app.get('/', (_req, res) => res.send('storage home'));
  app.post('/portal/pay', (_req, res) => res.send('payment gate'));
  app.post('/portal/stripe-webhook', (_req, res) => res.send('webhook boundary'));
  app.get('/rent', (_req, res) => res.send('storage signup'));
  app.use((_err, _req, res, _next) => res.status(413).send('Request too large'));
  const server = app.listen(0, '127.0.0.1');
  const ready = new Promise(r => server.once('listening', r));
  async function request(path, { host = general, method = 'GET', body, cookie, origin = 'https://' + host, headers = {} } = {}) {
    await ready;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path, method,
        headers: { Host: host, Origin: origin, ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) } }, res => {
        let text = ''; res.on('data', d => text += d); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      }); req.on('error', reject); req.end(body ? new URLSearchParams(body).toString() : undefined);
    });
  }
  const close = () => new Promise(r => server.close(r));
  return { request, close };
}
const cookies = r => (r.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
const csrf = r => r.text.match(/name="csrf" value="([^"]+)"/)[1];
const rows = [{ id: 'a', propertyAddress: 'One property', unitLabel: 'A', status: 'active', startDate: '2026-01-01', endDate: null,
  rentSchedule: [{ start_date: '2026-01-01', amount: '100.00' }], balanceDue: '123.45', depositHeld: '200.00', ledger: [{ date: '2026-12-01', description: '<script>bad()</script>' + ' long description'.repeat(20), debit: '150.00', credit: '26.55', balance: '123.45' }] },
  { id: 'b', propertyAddress: 'Another property', unitLabel: 'B', status: 'active', balanceDue: '-2.00', depositHeld: '0.00', ledger: [] }];
test('trusted hosts, CSRF, admin bridge, host-bound sessions and canonical multiple leases', async () => {
  const calls = [];
  const h = harness(async body => { calls.push(body); return body.action === 'login' ? { status: 200, json: { ok: true, session: 'admin-session', personId: 'ignored' } } : { status: 200, json: { ok: true, name: 'Tenant', leases: rows } }; });
  try {
    assert.equal((await h.request('/portal', { host: 'evil.example' })).status, 421);
    assert.equal((await h.request('/portal', { host: 'evil.example', headers: { 'x-forwarded-host': general } })).status, 421);
    assert.equal((await h.request('/rent')).status, 404);
    assert.equal((await h.request('/')).headers.location, '/portal');
    assert.equal((await h.request('/', { host: storage })).text, 'storage home');
    assert.equal((await h.request('/rent', { host: storage })).text, 'storage signup');
    const page = await h.request('/portal');
    assert.match(page.text, /Sophinvest/); assert.doesNotMatch(page.text, /Edgewood/);
    assert.equal(page.headers['cache-control'], 'no-store, max-age=0');
    assert.equal(page.headers['referrer-policy'], 'same-origin', 'native same-origin forms must retain their Origin');
    assert.equal(page.headers['content-security-policy'].match(/form-action ([^;]+)/)[1], "'self' https://selfstorage66.com https://tenant.sophinvest.com", 'native form redirects may reach only canonical portals');
    assert.equal((await h.request('/portal/handoff')).headers['referrer-policy'], 'no-referrer');
    const base = { method: 'POST', cookie: cookies(page), body: { csrf: csrf(page), email: 'a@example.com', password: 'correct-password' } };
    assert.equal((await h.request('/portal/login', { ...base, origin: 'https://evil.example' })).status, 403);
    assert.equal((await h.request('/portal/login', { ...base, origin: '' })).status, 403);
    assert.equal((await h.request('/portal/login', { ...base, origin: 'null' })).status, 403);
    assert.equal((await h.request('/portal/login', { ...base, body: { ...base.body, csrf: 'forged' } })).status, 403);
    assert.equal(calls.length, 0);
    const signed = await h.request('/portal/login', base);
    assert.equal(signed.status, 303);
    assert.match(signed.headers['set-cookie'][0], /Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=28800/);
    assert.doesNotMatch(signed.headers['set-cookie'].join(''), /Domain=/);
    assert.equal(calls[0].action, 'login');
    const sessionCookie = cookies(signed);
    const overview = await h.request('/portal?personId=other&leaseId=other', { cookie: sessionCookie });
    assert.match(overview.text, /One property/); assert.match(overview.text, /Another property/);
    assert.match(overview.text, /2026-01-01: \$100.00/); assert.match(overview.text, /\$123.45/); assert.match(overview.text, /\$-2.00/);
    assert.match(overview.text, /&lt;script&gt;/); assert.doesNotMatch(overview.text, /<script>bad/);
    assert.deepEqual(calls[1], { action: 'overview', session: 'admin-session' });
    const cross = await h.request('/portal', { host: storage, cookie: sessionCookie });
    assert.match(cross.text, /Log in/); assert.doesNotMatch(cross.text, /One property/);
    const other = await h.request('/portal'); assert.doesNotMatch(other.text, /One property/);
    const forged = await h.request('/portal', { cookie: '__Host-tenant=other-person-uuid' }); assert.doesNotMatch(forged.text, /One property/);
    const out = await h.request('/portal/logout', { ...base, cookie: cookies(page) + '; ' + sessionCookie });
    assert.equal(out.status, 303); assert.match(out.headers['set-cookie'].join(''), /Max-Age=0/);
    assert.equal((await h.request('/portal/pay', { ...base, host: storage, origin: 'https://evil.example' })).status, 403);
  } finally { await h.close(); }
});
test('set-password validates length, invalid/used/expired links, preserves errors and never signs in', async () => {
  let result = { status: 400, json: { error: 'internal details must never render' } }, calls = 0;
  const h = harness(async body => { assert.equal(body.action, 'set_password'); calls++; return result; });
  try {
    const page = await h.request('/set-password?token=TOPSECRET_LINK_TOKEN');
    assert.doesNotMatch(page.text, /TOPSECRET_LINK_TOKEN/); assert.match(page.text, /tenant-password\.js\?v=/); assert.match(page.text, /site\.css\?v=/); assert.equal(page.headers['referrer-policy'], 'no-referrer');
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    const opts = { method: 'POST', cookie: cookies(page), headers: { accept: 'application/json' }, body: { csrf: csrf(page), token: 'A'.repeat(43) + '.' + 'a'.repeat(64), password: 'long-password-123', password2: 'long-password-123' } };
    const bad = await h.request('/set-password', opts); assert.equal(bad.status, 400); assert.match(bad.text, /invalid or expired/); assert.doesNotMatch(bad.text, /internal/);
    for (const pw of ['short', 'x'.repeat(257)]) {
      assert.equal((await h.request('/set-password', { ...opts, body: { ...opts.body, password: pw, password2: pw } })).status, 400);
    }
    assert.equal(calls, 1);
    result = { status: 200, json: { ok: true } };
    const good = await h.request('/set-password', opts); assert.equal(good.status, 200); assert.equal(JSON.parse(good.text).location, '/portal?password=updated');
    assert.match(good.headers['set-cookie'].join(''), /__Host-tenant=;.*Max-Age=0/);
    assert.doesNotMatch(good.text, /long-password|A{43}/);
    assert.equal((await h.request('/set-password', { ...opts, body: { ...opts.body, password: 'x'.repeat(10000) } })).status, 413);
  } finally { await h.close(); }
});
test('legacy storage credentials transfer to storage only; webhook and payment boundaries remain', async () => {
  const h = harness(async () => ({ status: 401, json: {} }));
  try {
    const page = await h.request('/portal', { host: storage });
    const opts = { host: storage, method: 'POST', cookie: cookies(page), body: { csrf: csrf(page), email: 'legacy@example.com', password: 'legacy-password' } };
    const signed = await h.request('/portal/login', opts); assert.equal(signed.status, 303);
    const account = await h.request('/portal', { host: storage, cookie: cookies(signed) }); assert.match(account.text, /S3/); assert.match(account.text, /Bring your own lock/);
    const generalPage = await h.request('/portal');
    const denied = await h.request('/portal/login', { ...opts, host: general, cookie: cookies(generalPage), body: { ...opts.body, csrf: csrf(generalPage) } }); assert.equal(denied.status, 303);
    const transferUrl=new URL(denied.headers.location);assert.equal(transferUrl.hostname,storage);assert.equal(transferUrl.search,'');
    const handoffPage=await h.request('/portal/handoff',{host:storage});
    const consume={host:storage,method:'POST',cookie:cookies(handoffPage),body:{csrf:csrf(handoffPage),token:new URLSearchParams(transferUrl.hash.slice(1)).get('token')}};
    const redeemed=await h.request('/portal/handoff',consume);assert.equal(redeemed.status,200);
    const legacyAccount=await h.request('/portal',{host:storage,cookie:cookies(redeemed)});assert.match(legacyAccount.text,/S3/);
    assert.equal((await h.request('/portal/handoff',consume)).status,401);
    assert.equal((await h.request('/portal/stripe-webhook', { host: storage, method: 'POST' })).text, 'webhook boundary');
    assert.equal((await h.request('/portal/pay', { host: storage, method: 'POST' })).status, 403);
    assert.equal((await h.request('/PORTAL/PAY/', { host: storage, method: 'POST' })).status, 403);
    assert.equal((await h.request('/portal/legacy-inventory', { host: storage })).status, 404);
    const inventory = await h.request('/portal/legacy-inventory', { host: storage, headers: { 'x-storage-signup-secret': 'test-bridge' } });
    assert.deepEqual(JSON.parse(inventory.text), { count: 1, scryptCredentials: 1, pendingSignups: 0, withUnits: 1 });
  } finally { await h.close(); }
});
test('bridge has no admin credential fallback, fixed HTTPS destination, timeout, safe failures', async () => {
  let seen;
  const f = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ ok: true, name: 'é' })); };
  assert.equal((await P.bridgeClient({ ADMIN_SECRET: 'never-use' }, f)({ action: 'login' })).status, 503);
  assert.equal(seen, undefined);
  const env = { STORAGE_SIGNUP_SECRET: 'bridge-only', ADMIN_SECRET: 'never-use', ADMIN_BASE_URL: 'https://evil.example' };
  assert.equal((await P.bridgeClient(env, f)({ action: 'overview', session: 'opaque' })).status, 200);
  assert.equal(seen.url, 'https://admin.sophinvest.com/api/tenant-portal'); assert.equal(seen.init.redirect, 'error');
  assert.equal(seen.init.headers['x-storage-signup-secret'], 'bridge-only'); assert.equal(seen.init.headers['x-admin-secret'], undefined);
  assert.ok(seen.init.signal); assert.equal(seen.init.cache, 'no-store');
  assert.equal((await P.bridgeClient(env, async () => { throw new Error('secret'); })({})).status, 503);
  const source = fs.readFileSync(require.resolve('../tenant-portal'), 'utf8');
  assert.doesNotMatch(source, /console\.|env\.ADMIN_SECRET/);
  const client = fs.readFileSync(require.resolve('../assets/tenant-password.js'), 'utf8');
  assert.match(client, /history.replaceState/); assert.doesNotMatch(client, /localStorage|sessionStorage|console\./);
});
test('rate limits writes; expired sessions and revoked admin sessions fail closed', async () => {
  const h = harness(async () => ({ status: 401, json: {} }));
  try {
    const page = await h.request('/portal'); const opts = { method: 'POST', cookie: cookies(page), body: { csrf: csrf(page), email: 'x@example.com', password: 'wrong' } };
    for (let i = 0; i < 30; i++) assert.equal((await h.request('/portal/login', opts)).status, 401);
    assert.equal((await h.request('/portal/login', opts)).status, 429);
    const signed = P.pack('revoked', general, 'local-session-secret');
    const revoked = await h.request('/portal', { cookie: '__Host-tenant=' + signed }); assert.match(revoked.text, /Please log in again/);
    assert.equal(P.unpack(P.pack('expired', general, 's', -1), general, 's'), null);
    assert.equal(P.unpack(signed + 'x', general, 'local-session-secret'), null);
  } finally { await h.close(); }
});

for (const host of [storage, general]) test('actual admin invitation format reaches the boundary once on ' + host, async () => {
  const crypto = require('node:crypto');
  const token = crypto.randomBytes(32).toString('base64url') + '.' + crypto.createHash('sha256').update('tenant@example.test').digest('hex');
  let used = false, calls = 0;
  const h = harness(async body => {
    calls++; assert.equal(body.token, token);
    if (used) return { status: 400, json: { error: 'private expired/used reason' } };
    used = true; return { status: 200, json: { ok: true } };
  });
  try {
    const page = await h.request('/set-password', { host });
    assert.ok(page.text.indexOf('tenant-token.js?v=') < page.text.indexOf('tenant-password.js?v='));
    const opts = { host, method: 'POST', cookie: cookies(page), headers: { accept: 'application/json' }, body: { csrf: csrf(page), token, password: 'long-password-123', password2: 'long-password-123' } };
    for (const bad of ['', 'A'.repeat(108), token + 'x', token.replace('.', '..'), token.replace('.', '/'), token.toUpperCase(), token + '\n', 'x'.repeat(513)]) {
      const r = await h.request('/set-password', { ...opts, body: { ...opts.body, token: bad } });
      assert.equal(r.status, 400); assert.doesNotMatch(r.text, /private/);
    }
    assert.equal(calls, 0);
    assert.equal((await h.request('/set-password', opts)).status, 200);
    const replay = await h.request('/set-password', opts); assert.equal(replay.status, 400); assert.match(replay.text, /invalid or expired/); assert.doesNotMatch(replay.text, /private/);
    assert.equal(calls, 2); // One-use is enforced by admin, never cached or bypassed by the public app.
  } finally { await h.close(); }
});
test('browser uses the same validator and keeps dotted links only in page memory', () => {
  const vm = require('node:vm'), valid = require('../assets/tenant-token');
  const token = 'Z'.repeat(43) + '.' + 'b'.repeat(64);
  for (const value of [token, '', token + 'x', token + '\n', token.replace('.', ''), null]) {
    const browser = {}; vm.runInNewContext(fs.readFileSync(require.resolve('../assets/tenant-token'), 'utf8'), browser);
    assert.equal(browser.validTenantToken(value), valid(value));
  }
  for (const value of [token, 'invalid']) {
    const form = { parentElement: { hidden: false }, addEventListener() {} };
    const elements = { 'password-form': form, 'password-token': {}, 'link-error': { hidden: true }, password2: { addEventListener() {} } };
    let listener, erased = false;
    vm.runInNewContext(fs.readFileSync(require.resolve('../assets/tenant-password'), 'utf8'), {
      validTenantToken: valid, URLSearchParams, location: { search: '?token=' + value },
      history: { replaceState: (_a, _b, path) => { assert.equal(path, '/set-password'); erased = true; } },
      addEventListener: (_event, fn) => { listener = fn; }, document: { getElementById: id => elements[id] },
    });
    assert.equal(erased, true); listener();
    assert.equal(form.parentElement.hidden, !valid(value));
    assert.equal(elements['password-token'].value, valid(value) ? value : undefined);
  }
});
test('authenticated bridge probe discloses only status and transport classifications', async () => {
  const h = harness(async body => { assert.deepEqual(body, { action: 'bridge_probe' }); return { status: 400, json: { password: 'must-not-disclose' }, diagnostic: { outcome: 'response', upstreamStatus: 400 } }; });
  try {
    assert.equal((await h.request('/portal/bridge-diagnostics')).status, 404);
    const r = await h.request('/portal/bridge-diagnostics', { headers: { 'x-storage-signup-secret': 'test-bridge' } });
    assert.equal(r.status, 200); assert.deepEqual(JSON.parse(r.text), { configured: true, status: 400, outcome: 'response', upstreamStatus: 400 });
    assert.doesNotMatch(r.text, /must-not-disclose|password/);
  } finally { await h.close(); }
  const result = await P.bridgeClient({ STORAGE_SIGNUP_SECRET: 'local' }, async () => { throw Object.assign(new Error('secret'), { cause: { code: 'ENOTFOUND' } }); })({ action: 'bridge_probe' });
  assert.deepEqual(result.diagnostic, { outcome: 'transport_error', code: 'ENOTFOUND' });
});
test('legacy inventory distinguishes missing/unreadable data from a real empty file', () => {
  const os = require('node:os'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-inventory-')), file = path.join(dir, 'tenants.json');
  try {
    assert.deepEqual(P.readLegacyInventory(file), { source: 'missing' });
    fs.writeFileSync(file, '[]'); assert.deepEqual(P.readLegacyInventory(file), { source: 'ok', count: 0, scryptCredentials: 0, pendingSignups: 0, withUnits: 0 });
    fs.writeFileSync(file, '{}'); assert.deepEqual(P.readLegacyInventory(file), { source: 'invalid' });
    fs.writeFileSync(file, 'broken'); assert.deepEqual(P.readLegacyInventory(file), { source: 'unreadable' });
  } finally { fs.rmSync(dir, { recursive: true }); }
});

for (const [from,to] of [[general,storage],[storage,general]]) test('login transfers once from '+from+' to '+to+' without passwords or sessions in URL',async()=>{
  const token='T'.repeat(43)+'.'+'S'.repeat(43),session='fresh-admin-session';let consumed=false;
  const portals=[{host:to,name:'Portal',units:[{leaseId:'a',propertyAddress:'One property',unitLabel:'A'}]}];
  const h=harness(async body=>{
    if(body.action==='login')return {status:200,json:{ok:true,session:'source-session',portals}};
    if(body.action==='handoff'){assert.equal(body.host,to);assert.equal(body.session,'source-session');return {status:200,json:{ok:true,token,host:to}};}
    if(body.action==='redeem_handoff'){
      assert.equal(body.host,to);assert.equal(body.token,token);
      if(consumed)return {status:401,json:{}};consumed=true;return {status:200,json:{ok:true,session}};
    }
    assert.equal(body.session,session);return {status:200,json:{ok:true,leases:rows,portals}};
  });
  try{
    const page=await h.request('/portal',{host:from});
    const login=await h.request('/portal/login',{host:from,method:'POST',cookie:cookies(page),body:{csrf:csrf(page),email:'tenant@example.test',password:'long-test-password'}});
    assert.equal(login.status,303);const url=new URL(login.headers.location);assert.equal(url.hostname,to);assert.equal(url.pathname,'/portal/handoff');
    assert.equal(url.search,'');assert.doesNotMatch(url.href,/source-session|long-test-password|tenant@example/);
    const target=await h.request('/portal/handoff',{host:to});assert.match(target.text,/Signing you in/);assert.doesNotMatch(target.text,new RegExp(token));
    const opts={host:to,method:'POST',cookie:cookies(target),body:{csrf:csrf(target),token}};
    assert.equal((await h.request('/portal/handoff',{...opts,origin:'https://evil.test'})).status,403);
    const accepted=await h.request('/portal/handoff',opts);assert.equal(accepted.status,200);assert.equal(JSON.parse(accepted.text).location,'/portal?view=account');
    assert.match(accepted.headers['set-cookie'][0],/Secure; HttpOnly; SameSite=Strict/);assert.doesNotMatch(accepted.headers['set-cookie'].join(''),/Domain=/);
    const account=await h.request('/portal?view=account',{host:to,cookie:cookies(accepted)});assert.match(account.text,/One property/);assert.doesNotMatch(account.text,/Another property/);
    assert.equal((await h.request('/portal/handoff',opts)).status,401);
  }finally{await h.close();}
});
test('mixed holdings show both portals and units; selection is authenticated, host-checked, and filters the account',async()=>{
  const portals=[{host:general,name:'Sophinvest',units:[{leaseId:'a',propertyAddress:'One property',unitLabel:'A'}]},
    {host:storage,name:'SelfStorage66',units:[{leaseId:'b',propertyAddress:'Another property',unitLabel:'B'}]}];
  let transfers=0;
  const h=harness(async body=>{
    if(body.action==='login')return {status:200,json:{ok:true,session:'mixed',portals}};
    if(body.action==='handoff'){transfers++;return {status:200,json:{ok:true,host:storage,token:'M'.repeat(43)+'.'+'N'.repeat(43)}};}
    return {status:200,json:{ok:true,leases:rows,portals}};
  });
  try{
    const page=await h.request('/portal');
    const signed=await h.request('/portal/login',{method:'POST',cookie:cookies(page),body:{csrf:csrf(page),email:'mixed@example.test',password:'long-test-password'}});
    assert.equal(signed.headers.location,'/portal');
    const jar=cookies(page)+'; '+cookies(signed);
    const chooser=await h.request('/portal',{cookie:jar});assert.match(chooser.text,/Choose your portal/);assert.match(chooser.text,/One property/);assert.match(chooser.text,/Another property/);
    const opts={method:'POST',cookie:jar,body:{csrf:csrf(chooser),host:'evil.test'}};
    assert.equal((await h.request('/portal/select',opts)).status,401);assert.equal(transfers,0);
    const own=await h.request('/portal/select',{...opts,body:{...opts.body,host:general}});assert.equal(own.headers.location,'/portal?view=account');
    const account=await h.request('/portal?view=account',{cookie:jar});assert.match(account.text,/One property/);assert.doesNotMatch(account.text,/Another property/);assert.match(account.text,/Choose another portal/);
    const other=await h.request('/portal/select',{...opts,body:{...opts.body,host:storage}});assert.equal(new URL(other.headers.location).hostname,storage);assert.equal(transfers,1);
  }finally{await h.close();}
});
test('untrusted portal metadata never becomes an open redirect',async()=>{
  const h=harness(async()=>({status:200,json:{ok:true,session:'private',portals:[{host:'evil.test',units:[{leaseId:'a'}]}]}}));
  try{
    const page=await h.request('/portal');
    const r=await h.request('/portal/login',{method:'POST',cookie:cookies(page),body:{csrf:csrf(page),email:'tenant@example.test',password:'long-test-password'}});
    assert.equal(r.status,503);assert.equal(r.headers.location,undefined);
  }finally{await h.close();}
});
test('transfer script erases the fragment before any request and never persists credentials',()=>{
 const source=fs.readFileSync(require.resolve('../assets/tenant-handoff'),'utf8');
 assert.ok(source.indexOf('history.replaceState')<source.indexOf('fetch('));assert.doesNotMatch(source,/localStorage|sessionStorage|console\./);
});
