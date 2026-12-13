// Shared tenant portal (SOP-13051). Admin alone authenticates person-linked tenants
// and selects leases. Legacy storage identities remain separate until verified migration.
const crypto = require('node:crypto');
const express = require('express');
const L = require('./lib');
const V = require('./views');
const PV = require('./tenant-views');
const validTenantToken = require('./assets/tenant-token');
const HOURS8 = 8 * 3600e3;
const SESSION = '__Host-tenant';
const CSRF = '__Host-tenant-csrf';
const profiles = {
  'selfstorage66.com': { storage: true, name: 'SelfStorage66' },
  'www.selfstorage66.com': { storage: true, name: 'SelfStorage66' },
  'selfstorage66-com.51-81-243-93.sslip.io': { storage: true, name: 'SelfStorage66' },
  'tenant.sophinvest.com': { storage: false, name: 'Sophinvest' },
};
function profileFor(req, env = process.env) {
  const host = String(req.headers.host || '').toLowerCase();
  const hubOrigin = require('./hub-config').origin(env);
  if (hubOrigin && host === new URL(hubOrigin).host) return { storage:false,hub:true,name:'The Hub',host,origin:hubOrigin };
  if (profiles[host]) return { ...profiles[host], host, origin: 'https://' + host };
  if (env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    return { storage: true, name: 'SelfStorage66', host, origin: 'http://' + host };
  }
  return null;
}
const canonicalHost = profile => profile.hub ? profile.host : profile.storage ? 'selfstorage66.com' : 'tenant.sophinvest.com';
const handoffOrigins = env => ['https://selfstorage66.com', 'https://tenant.sophinvest.com', require('./hub-config').origin(env)].filter(Boolean);
const trustedDestination = (host, env) => handoffOrigins(env).includes('https://' + host);
const validHandoff = token => typeof token === 'string' && token.length <= 1024 && /^(?:[\w-]{43}|[\w-]+\.[\w-]{43})$/.test(token);
function portalList(value, env) {
  if (!Array.isArray(value) || !value.length || value.length > handoffOrigins(env).length) return null;
  const hosts = new Set();
  for (const p of value) {
    if (!p || !trustedDestination(p.host, env) || hosts.has(p.host) || !Array.isArray(p.units) || !p.units.length) return null;
    hosts.add(p.host);
  }
  return value;
}
function cookie(req, name) {
  return (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(name + '='))?.slice(name.length + 1);
}
function equal(a, b) {
  return typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
function pack(value, host, secret, ttl = HOURS8) {
  return L.makeSession(JSON.stringify({ host, value }), secret, ttl);
}
function unpack(token, host, secret) {
  try { const p = JSON.parse(L.readSession(token, secret)); return p.host === host ? p.value : null; } catch { return null; }
}
const cookieValue = (name, value, age = 28800) => `${name}=${value}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`;
function bridgeClient(env = process.env, fetchImpl = fetch) {
  // Fixed destination: neither a browser nor an environment URL can send the bridge secret elsewhere.
  return async body => {
    if (!env.STORAGE_SIGNUP_SECRET) return { status: 503, json: {}, diagnostic: { outcome: 'unconfigured' } };
    try {
      const r = await fetchImpl('https://admin.sophinvest.com/api/tenant-portal', {
        method: 'POST', redirect: 'error', cache: 'no-store',
        headers: { 'content-type': 'application/json', 'x-storage-signup-secret': env.STORAGE_SIGNUP_SECRET },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      // Bound the response as well as the request; never log provider bodies.
      let text = '', bytes = 0; const decoder = new TextDecoder();
      for await (const part of r.body) {
        bytes += part.length;
        if (bytes > 2 * 1024 * 1024) throw new Error('size');
        text += decoder.decode(part, { stream: true });
      }
      return { status: r.status, json: JSON.parse(text + decoder.decode()), diagnostic: { outcome: 'response', upstreamStatus: r.status } };
    } catch (error) {
      // Allowlisted transport classifications only. Never return messages, URLs or provider bodies.
      const code = error?.cause?.code || error?.code;
      const allowed = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT'];
      return { status: 503, json: {}, diagnostic: { outcome: error?.name === 'TimeoutError' ? 'timeout' : 'transport_error', code: allowed.includes(code) ? code : 'OTHER' } };
    }
  };
}
function rateLimiter() {
  const hits = new Map();
  return (key, max, windowMs = 15 * 60e3) => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
    if (!hits.has(key)) {
      if (hits.size >= 10000) return true; // bounded memory; fail closed under a distributed flood
      hits.set(key, { n: 0, until: now + windowMs });
    }
    return ++hits.get(key).n > max;
  };
}
function inventoryCounts(tenants) {
  return { count: tenants.length, scryptCredentials: tenants.filter(t => /^scrypt\$/.test(t.passwordHash || '')).length,
    pendingSignups: tenants.filter(t => t.pendingSignupId).length, withUnits: tenants.filter(t => t.unit).length };
}
function readLegacyInventory(file) {
  try {
    const tenants = JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
    if (!Array.isArray(tenants) || tenants.some(t => !t || typeof t !== 'object' || Array.isArray(t))) return { source: 'invalid' };
    return { source: 'ok', ...inventoryCounts(tenants) };
  } catch (error) { return { source: error.code === 'ENOENT' ? 'missing' : 'unreadable' }; }
}
function install(app, { env = process.env, secret, loadTenants, getLegacyInventory = () => inventoryCounts(loadTenants()), who, setLegacySession, payEnabled, sendInquiry = async () => { throw new Error('mail unavailable'); }, callAdmin = bridgeClient(env) }) {
  const limited = rateLimiter();
  // Compatibility only: un-migrated JSON accounts remain storage accounts.
  // An opaque nonce is accepted only while present in this issuing process.
  // Restart or another worker fails closed; no signed token can replay after deletion.
  const legacyTransfers = new Map();
  const pruneLegacy = () => { for (const [key, value] of legacyTransfers) if (value.expires <= Date.now()) legacyTransfers.delete(key); };

  app.use((req, res, next) => {
    const profile = profileFor(req, env);
    if (!profile) return res.status(421).send('Unknown host');
    req.portalProfile = profile;
    // General portal never exposes storage sign-up, booking or payment flows.
    if (!profile.storage && !['/', '/portal', '/portal/login', '/portal/logout', '/portal/select', '/portal/handoff', '/set-password', '/healthz', '/version', '/api/version', '/portal/legacy-inventory', '/portal/bridge-diagnostics'].includes(req.path) && !req.path.startsWith('/assets/') && !req.path.startsWith('/favicon') && !(profile.hub && ['/hub/inquiry','/hub/availability'].includes(req.path))) return res.status(404).end();
    next();
  });
  app.get(['/version', '/api/version'], (_req, res) => res.set('Cache-Control', 'no-store').json(PV.release));
  const router = express.Router();
  router.use((req, res, next) => {
    // Native forms need a same-origin Origin header. Token landing pages use fetch
    // and suppress referrers entirely so reset links never reach asset request logs.
    const referrerPolicy = ['/set-password', '/portal/handoff'].includes(req.path) ? 'no-referrer' : 'same-origin';
    res.set({ 'Cache-Control': 'no-store, max-age=0', 'Referrer-Policy': referrerPolicy, 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; form-action 'self' ${handoffOrigins(env).join(' ')}; frame-ancestors 'none'; base-uri 'none'` });
    let csrf = cookie(req, CSRF);
    if (!unpack(csrf, req.portalProfile.host, secret)) {
      csrf = pack(crypto.randomBytes(24).toString('hex'), req.portalProfile.host, secret);
      res.append('Set-Cookie', cookieValue(CSRF, csrf));
    }
    req.portalCsrf = csrf;
    next();
  });
  router.use(express.urlencoded({ extended: false, limit: '8kb', parameterLimit: 10 }));
  router.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    if (req.get('origin') !== req.portalProfile.origin || req.get('sec-fetch-site') === 'cross-site' ||
      !equal(req.body?.csrf, cookie(req, CSRF)) || !unpack(cookie(req, CSRF), req.portalProfile.host, secret)) return res.status(403).send('Please reload the page and try again.');
    if (limited(req.ip, 30)) return res.status(429).send('Too many attempts. Try again later.');
    next();
  });
  require('./hub').install(router, { callAdmin, sendInquiry, limited });
  const login = (req, res, opts = {}) => res.send(PV.login({ profile: req.portalProfile, csrf: req.portalCsrf, ...opts }));
  const setSession = (req, res, session) => res.append('Set-Cookie', cookieValue(SESSION, pack(session, req.portalProfile.host, secret)));
  const unavailable = (req, res) => res.status(503).send(PV.message({ profile: req.portalProfile, text: 'Your account is temporarily unavailable. Please try again shortly.' }));
  const transfer = async (req, res, session, host) => {
    if (!trustedDestination(host, env)) return unavailable(req, res);
    const r = await callAdmin({ action: 'handoff', session, host });
    if (r.status !== 200 || !r.json.ok || r.json.host !== host || !validHandoff(r.json.token)) return unavailable(req, res);
    // Fragment keeps the one-use credential out of web-server request logs.
    res.redirect(303, 'https://' + host + '/portal/handoff#token=' + encodeURIComponent(r.json.token));
  };
  router.get('/portal/handoff', (req, res) => res.send(PV.handoff({ profile: req.portalProfile, csrf: req.portalCsrf })));
  router.post('/portal/handoff', async (req, res) => {
    const token = req.body.token;
    const fail = () => res.status(401).json({ ok: false, error: 'This login transfer is invalid or expired. Please log in again.' });
    if (!validHandoff(token)) return fail();
    pruneLegacy();
    const key = crypto.createHash('sha256').update(token).digest('hex');
    const legacy = legacyTransfers.get(key);
    if (legacy) {
      if (req.portalProfile.host !== 'selfstorage66.com') return fail();
      const tenants = loadTenants().filter(t => t.email === legacy.email);
      if (tenants.length !== 1 || tenants[0].passwordHash !== legacy.passwordHash) { legacyTransfers.delete(key); return fail(); }
      legacyTransfers.delete(key); // Synchronous consume before issuing any cookie.
      res.append('Set-Cookie', cookieValue(SESSION, '', 0));
      setLegacySession(req, res, legacy.email);
      return res.json({ ok: true, location: '/portal' });
    }
    const r = await callAdmin({ action: 'redeem_handoff', token, host: req.portalProfile.host });
    if (r.status !== 200 || !r.json.ok || typeof r.json.session !== 'string' || r.json.session.length > 3000) return fail();
    setSession(req, res, r.json.session);
    res.append('Set-Cookie', 'ss66=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
    return res.json({ ok: true, location: '/portal?view=account' });
  });
  router.post('/portal/select', async (req, res) => {
    const session = unpack(cookie(req, SESSION), req.portalProfile.host, secret);
    if (!session || !trustedDestination(req.body.host, env)) return res.status(401).send(PV.message({ profile: req.portalProfile, text: 'Please log in again.' }));
    const r = await callAdmin({ action: 'overview', session });
    const portals = r.status === 200 && r.json.ok && portalList(r.json.portals, env);
    if (!portals || !portals.some(p => p.host === req.body.host)) return res.status(401).send(PV.message({ profile: req.portalProfile, text: 'Please log in again.' }));
    if (req.body.host === canonicalHost(req.portalProfile)) return res.redirect(303, '/portal?view=account');
    return transfer(req, res, session, req.body.host);
  });
  router.get('/portal', async (req, res) => {
    const session = unpack(cookie(req, SESSION), req.portalProfile.host, secret);
    if (session) {
      if (limited('read:' + req.ip, 120)) return res.status(429).send('Too many requests. Try again later.');
      const r = await callAdmin({ action: 'overview', session });
      if (r.status === 200 && r.json.ok && Array.isArray(r.json.leases)) {
        const portals = portalList(r.json.portals, env);
        if (!portals) return unavailable(req, res);
        if (portals.length === 1 && portals[0].host !== canonicalHost(req.portalProfile)) return transfer(req, res, session, portals[0].host);
        const selected = portals.find(p => p.host === canonicalHost(req.portalProfile));
        if (portals.length > 1 && req.query.view !== 'account') return res.send(PV.chooser({ portals, profile: req.portalProfile, csrf: req.portalCsrf }));
        if (!selected) return unavailable(req, res);
        const ids = new Set(selected.units.map(u => u.leaseId));
        return res.send(PV.overview({ data: { ...r.json, leases: r.json.leases.filter(l => ids.has(l.id)), multiplePortals: portals.length > 1 }, profile: req.portalProfile, csrf: req.portalCsrf }));
      }
      if (r.status !== 401) return res.status(503).send(PV.message({ profile: req.portalProfile, text: 'Your account is temporarily unavailable. Please try again shortly.' }));
      res.append('Set-Cookie', cookieValue(SESSION, '', 0));
      return login(req, res, { error: 'Please log in again.' });
    }
    if (req.portalProfile.storage) {
      const email = who(req), t = email && loadTenants().find(x => x.email === email);
      if (t) return res.send(V.portalHome({ tenant: t, payEnabled, csrf: req.portalCsrf, flash: req.query.paid ? 'Thank you. Your payment shows below once the card company confirms it.' : '' }));
    }
    login(req, res, { info: req.query.password === 'updated' ? 'Your password is saved. Please log in.' : '' });
  });
  router.post('/portal/login', async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;
    if (!email || email.length > 254 || typeof password !== 'string' || !password.length || password.length > 256) return login(req, res.status(401), { error: 'That email and password do not match.' });
    const r = await callAdmin({ action: 'login', email, password });
    if (r.status === 200 && r.json.ok && typeof r.json.session === 'string' && r.json.session.length <= 3000) {
      const portals = portalList(r.json.portals, env);
      if (!portals) return unavailable(req, res);
      if (portals.length === 1 && portals[0].host !== canonicalHost(req.portalProfile)) return transfer(req, res, r.json.session, portals[0].host);
      setSession(req, res, r.json.session);
      res.append('Set-Cookie', 'ss66=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
      return res.redirect(303, '/portal');
    }
    // Legacy compatibility verifies the existing credential and transfers only to storage.
    // It never grants an admin person session or substitutes balances for one.
    const matches = loadTenants().filter(x => x.email === email);
    const t = r.status === 401 && matches.length === 1 && matches[0];
    if (t && L.verifyPassword(password, t.passwordHash)) {
      if (!req.portalProfile.storage) {
        pruneLegacy();
        if (legacyTransfers.size >= 10000) return unavailable(req, res);
        const token = crypto.randomBytes(32).toString('base64url');
        legacyTransfers.set(crypto.createHash('sha256').update(token).digest('hex'), { email, passwordHash: t.passwordHash, expires: Date.now() + 90000 });
        return res.redirect(303, 'https://selfstorage66.com/portal/handoff#token=' + token);
      }
      res.append('Set-Cookie', cookieValue(SESSION, '', 0));
      setLegacySession(req, res, email);
      return res.redirect(303, '/portal');
    }
    login(req, res.status(r.status >= 500 ? 503 : 401), { error: r.status >= 500 ? 'Login is temporarily unavailable. Please try again shortly.' : 'That email and password do not match.' });
  });
  router.post('/portal/logout', (_req, res) => {
    res.append('Set-Cookie', cookieValue(SESSION, '', 0));
    res.append('Set-Cookie', cookieValue(CSRF, '', 0));
    res.append('Set-Cookie', 'ss66=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
    res.redirect(303, '/portal');
  });
  // Tokens are captured by a first-party script and removed from the address before rendering
  // the password form. They never appear in server-rendered HTML, redirects or referrers.
  router.get('/set-password', (req, res) => res.send(PV.password({ profile: req.portalProfile, csrf: req.portalCsrf })));
  router.post('/set-password', async (req, res) => {
    const { token, password, password2 } = req.body;
    const render = error => req.get('accept') === 'application/json' ? res.json({ ok: false, error }) : res.send(PV.password({ profile: req.portalProfile, csrf: req.portalCsrf, error }));
    if (typeof password !== 'string' || password.length < 12 || password.length > 256 || password !== password2) { res.status(400); return render('Use 12–256 characters and enter the same password twice.'); }
    if (!validTenantToken(token)) { res.status(400); return render('This link is invalid or expired. Please ask our office for a new link.'); }
    const r = await callAdmin({ action: 'set_password', token, password });
    if (r.status === 200 && r.json.ok) {
      res.append('Set-Cookie', cookieValue(SESSION, '', 0));
      res.append('Set-Cookie', 'ss66=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
      return req.get('accept') === 'application/json' ? res.json({ ok: true, location: '/portal?password=updated' }) : res.redirect(303, '/portal?password=updated');
    }
    res.status(r.status >= 500 ? 503 : 400);
    render(r.status >= 500 ? 'We could not save your password. Please try again shortly.' : 'This link is invalid or expired. Please ask our office for a new link.');
  });
  // Authenticated, read-only probe through the actual public -> admin bridge. An
  // unsupported action returns 400 only after admin authenticates the shared secret.
  app.get('/portal/bridge-diagnostics', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!env.STORAGE_SIGNUP_SECRET || !equal(req.get('x-storage-signup-secret'), env.STORAGE_SIGNUP_SECRET)) return res.status(404).end();
    if (limited('diagnostic:' + req.ip, 6, 60000)) return res.status(429).end();
    const r = await callAdmin({ action: 'bridge_probe' });
    res.json({ configured: true, status: r.status, ...r.diagnostic });
  });
  // Counts only, no tenant identities or hashes. Used for the requested compatibility inventory.
  app.get('/portal/legacy-inventory', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!env.STORAGE_SIGNUP_SECRET || !equal(req.get('x-storage-signup-secret'), env.STORAGE_SIGNUP_SECRET)) return res.status(404).end();
    res.json(getLegacyInventory());
  });
  app.use((req, res, next) => {
    // Express routes ignore case and accept a trailing slash. Apply the security
    // boundary to the same path variants so /PORTAL/PAY cannot bypass CSRF.
    const route = req.path.toLowerCase().replace(/\/+$/, '');
    return ((req.portalProfile.hub && (route === '' || route === '/hub/inquiry' || route === '/hub/availability')) || route === '/set-password' || route === '/portal' || (route.startsWith('/portal/') && route !== '/portal/stripe-webhook')) ? router(req, res, next) : next();
  });
  app.get('/', (req, res, next) => (req.portalProfile.storage || req.portalProfile.hub) ? next() : res.redirect(302, '/portal'));
}
module.exports = { install, profileFor, bridgeClient, rateLimiter, pack, unpack, readLegacyInventory };
