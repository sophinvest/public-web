'use strict';
/*
 * public-web form handler (SOP-12388).
 *
 * What it does, in plain steps:
 *  1. The static sites keep WordPress's own browser scripts, which post to the WordPress addresses
 *     /wp-json/contact-form-7/v1/contact-forms/<id>/feedback (Contact Form 7) and /wp-admin/admin-ajax.php
 *     (the 10Web/Elementor "Contact Us" form on sophinvest.com). Each site's nginx forwards those two
 *     paths here and tells us which site it is in the X-Form-Site header.
 *  2. We check the fields the way Contact Form 7 does (required, email, phone, url, number).
 *  3. We check reCAPTCHA v3 with that site's own secret: a missing token or a score of 0.50 or lower is spam,
 *     exactly Contact Form 7's rule. Sites without reCAPTCHA keys in WordPress (sellmyvacationrental.com and
 *     the Elementor form) have none here either.
 *  4. We send the mail from that site's own SMTP account, using the same templates, forced From address and
 *     Reply-To as WordPress, then answer in the same JSON shape the WordPress scripts expect.
 *  5. The sophinvest.com intro form (CF7 id 531) also posts its fields to admin's /api/intro-referrals, as the
 *     WordPress "CF7 to Zapier" hook did.
 *
 * Secrets come only from environment variables: SMTP_PASS_<SITE>, RECAPTCHA_SECRET_<SITE>.
 */
const express = require('express');
const multer = require('multer');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
const { validateFields, buildCf7Mail, fieldValue, escapeHtml, stripCrlf, EMAIL_RE } = require('./lib');

const sites = require('./sites.json');
const forms = {};
for (const f of fs.readdirSync(path.join(__dirname, 'forms'))) {
  if (f.endsWith('.json')) { const j = require(path.join(__dirname, 'forms', f)); j.id = Number(j.id); forms[`${j.site}-${j.id}`] = j; }
}

const env = process.env;
const RECAPTCHA_MODE = env.RECAPTCHA_MODE || 'enforce'; // enforce | log-only (testing only)
const TEST_RECIPIENT = env.TEST_RECIPIENT || ''; // when set, every mail goes only to this address (testing only)
const INTRO_URL = env.INTRO_REFERRALS_URL || 'https://admin.sophinvest.com/api/intro-referrals';
const INTRO_MODE = env.INTRO_REFERRALS_MODE || 'live'; // live | dryrun
const SUBMISSIONS_DIR = env.SUBMISSIONS_DIR || '/data/submissions';
const upper = (k) => k.toUpperCase();

const app = express();
app.set('trust proxy', true);
const upload = multer({ limits: { fileSize: 1024 * 1024, files: 0, fields: 200 } }).none();

// Small abuse guard (WordPress had none): 30 posts per IP per minute.
const hits = new Map();
function limited(ip) {
  const now = Date.now(); const e = hits.get(ip);
  if (!e || now > e.reset) { hits.set(ip, { n: 1, reset: now + 60000 }); return false; }
  return ++e.n > 30;
}

function log(obj) { console.log(JSON.stringify({ t: new Date().toISOString(), ...obj })); }

function saveSubmission(siteKey, rec) {
  try {
    fs.mkdirSync(SUBMISSIONS_DIR, { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(SUBMISSIONS_DIR, `${siteKey}.jsonl`), JSON.stringify(rec) + '\n', { mode: 0o600 });
  } catch (e) { log({ level: 'warn', msg: 'submission not stored', err: e.code || e.message }); }
}

const transports = {};
function transportFor(siteKey) {
  if (transports[siteKey]) return transports[siteKey];
  const s = sites[siteKey].smtp;
  const opt = { host: s.host, port: s.port, secure: s.secure, requireTLS: false, connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 30000 };
  if (s.auth) {
    const pass = env[`SMTP_PASS_${upper(siteKey)}`];
    if (!pass) throw new Error(`SMTP_PASS_${upper(siteKey)} is not set`);
    opt.auth = { user: s.user, pass: pass.replace(/\s+/g, '') };
  } else { opt.ignoreTLS = true; }
  return (transports[siteKey] = nodemailer.createTransport(opt));
}

async function sendMail(siteKey, msg) {
  if (TEST_RECIPIENT) msg.to = TEST_RECIPIENT;
  await transportFor(siteKey).sendMail(msg);
}

// Contact Form 7's reCAPTCHA v3 check: token required, score must be above 0.50.
async function recaptchaOk(siteKey, token) {
  const site = sites[siteKey];
  if (!site.recaptchaSiteKey) return { ok: true, skipped: true };
  const secret = env[`RECAPTCHA_SECRET_${upper(siteKey)}`];
  if (!secret) { log({ level: 'error', site: siteKey, msg: 'reCAPTCHA secret missing; failing closed' }); return { ok: false, reason: 'no-secret' }; }
  if (!token) return { ok: false, reason: 'no-token' };
  try {
    const r = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(10000),
    });
    if (r.status !== 200) return { ok: false, reason: `http-${r.status}` };
    const j = await r.json();
    const score = typeof j.score === 'number' ? j.score : 0;
    return { ok: 0.5 < score, score, reason: j['error-codes'] ? String(j['error-codes']) : undefined };
  } catch (e) { return { ok: false, reason: 'verify-failed' }; }
}

async function introReferral(posted, ip) {
  const body = {
    senderName: fieldValue(posted['sender-name']), bankName: fieldValue(posted['bank-name']), senderEmail: fieldValue(posted['sender-email']),
    member1Name: fieldValue(posted['member1-name']), member1Email: fieldValue(posted['member1-email']),
    member2Name: fieldValue(posted['member2-name']), member2Email: fieldValue(posted['member2-email']),
    member3Name: fieldValue(posted['member3-name']), member3Email: fieldValue(posted['member3-email']),
    note: fieldValue(posted['intro-note']),
  };
  if (INTRO_MODE !== 'live') { log({ event: 'INTRO_REFERRALS_DRYRUN', method: 'POST', url: INTRO_URL, headers: ['content-type'], body }); return true; }
  try {
    const r = await fetch(INTRO_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip || '' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    log({ event: 'intro-referrals', status: r.status });
    if ([200, 201, 202, 204, 205].includes(r.status)) return true;
  } catch (e) { log({ level: 'error', event: 'intro-referrals', err: e.message }); }
  // The WordPress hook emailed jean@sophinvest.com when the hook failed.
  try { await sendMail('sophinvest', { from: { name: sites.sophinvest.from.name, address: sites.sophinvest.from.email }, to: 'jean@sophinvest.com', subject: 'Intro referral hook failed', text: `The intro-referrals hook did not accept a submission from ${body.senderEmail}. The introduction email itself was sent.\n\n${JSON.stringify(body, null, 2)}` }); } catch (e) { log({ level: 'error', msg: 'hook-failure mail failed', err: e.message }); }
  return false;
}

// ---- Contact Form 7 ----
app.post('/wp-json/contact-form-7/v1/contact-forms/:id/feedback', upload, async (req, res) => {
  const ip = req.ip;
  const siteKey = String(req.get('x-form-site') || '');
  const site = sites[siteKey];
  const form = site && forms[`${siteKey}-${parseInt(req.params.id, 10)}`];
  if (!form) return res.status(404).json({ code: 'wpcf7_not_found', message: 'The requested contact form was not found.', data: { status: 404 } });
  if (limited(ip)) return res.status(429).json({ code: 'rate_limited', message: 'Too many requests.', data: { status: 429 } });

  const posted = req.body || {};
  const unit = /^wpcf7-f\d+-p\d+-o\d+$/.test(posted._wpcf7_unit_tag || '') ? posted._wpcf7_unit_tag : `wpcf7-f${form.id}-p0-o1`;
  const out = (status, messageKey, extra = {}) => res.json({ contact_form_id: form.id, status, message: form.messages[messageKey], posted_data_hash: '', into: `#${unit}`, invalid_fields: [], ...extra });

  const invalid = validateFields(form.fields, posted, form.messages);
  if (invalid.length) {
    return out('validation_failed', 'validation_error', {
      invalid_fields: invalid.map((i) => ({ into: `span.wpcf7-form-control-wrap[data-name="${i.name}"]`, message: i.message, idref: null, error_id: `${unit}-ve-${i.name}` })),
    });
  }

  const rc = await recaptchaOk(siteKey, posted._wpcf7_recaptcha_response);
  const spam = !rc.ok && RECAPTCHA_MODE === 'enforce';
  if (!rc.ok) log({ event: spam ? 'spam-blocked' : 'recaptcha-logonly', site: siteKey, form: form.id, reason: rc.reason, score: rc.score });
  if (spam) { saveSubmission(siteKey, { ts: new Date().toISOString(), form: form.id, status: 'spam', ip, data: posted }); return out('spam', 'spam'); }

  if (siteKey === 'sophinvest' && form.id === 531) introReferral(posted, ip).catch((e) => log({ level: 'error', msg: e.message }));

  let status = 'mail_sent';
  try { await sendMail(siteKey, buildCf7Mail(form, site, posted, TEST_RECIPIENT)); }
  catch (e) { status = 'mail_failed'; log({ level: 'error', event: 'mail_failed', site: siteKey, form: form.id, err: e.message }); }
  saveSubmission(siteKey, { ts: new Date().toISOString(), form: form.id, status, ip, data: Object.fromEntries(Object.entries(posted).filter(([k]) => !k.startsWith('_wpcf7'))) });
  return out(status, status === 'mail_sent' ? 'mail_sent_ok' : 'mail_sent_ng');
});

// ---- 10Web / Elementor "Contact Us" form on sophinvest.com (post 132, form 429tek4b) ----
const EL = {
  fields: [{ id: 'name', label: 'Name', type: 'text' }, { id: 'email', label: 'Email', type: 'email' }, { id: 'message', label: 'Message', type: 'textarea' }],
  success: 'The form was sent successfully.', error: 'An error occurred.', required: 'This field is required.', invalid: 'There\'s something wrong. The form is invalid.',
  to: 'jean@sophinvest.com', subject: 'New message from Sophinvest website', fromAddr: 'email@sophinvest.com', fromName: 'Sophinvest website',
};
app.post('/wp-admin/admin-ajax.php', upload, async (req, res) => {
  const ip = req.ip;
  if ((req.body || {}).action !== 'tenweb_builder_forms_send_form' || req.get('x-form-site') !== 'sophinvest') return res.status(400).type('text').send('0');
  if (limited(ip)) return res.status(429).json({ success: false, data: { message: EL.error, errors: {}, data: [] } });
  const b = req.body; const errors = {}; const vals = {};
  for (const f of EL.fields) {
    const v = fieldValue((b.form_fields && b.form_fields[f.id]) !== undefined ? b.form_fields[f.id] : b[`form_fields[${f.id}]`]); vals[f.id] = v;
    if (v === '') errors[f.id] = EL.required; else if (f.type === 'email' && !EMAIL_RE.test(v)) errors[f.id] = EL.invalid;
  }
  if (Object.keys(errors).length) return res.json({ success: false, data: { message: EL.invalid, errors, data: [] } });
  const now = new Date();
  const lines = EL.fields.map((f) => `${f.label}: ${escapeHtml(vals[f.id])}`);
  const meta = [`Date: ${now.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })}`, `Time: ${now.toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles' })}`, `Page URL: ${escapeHtml(stripCrlf(req.get('referer') || ''))}`, `User Agent: ${escapeHtml(stripCrlf(req.get('user-agent') || ''))}`, `Remote IP: ${escapeHtml(ip || '')}`];
  const html = `${lines.join('<br>')}<br>---<br><br>${meta.join('<br>')}<br>`;
  try {
    await sendMail('sophinvest', { from: { name: EL.fromName, address: sites.sophinvest.from.email }, to: EL.to, replyTo: vals.email, subject: EL.subject, html });
    saveSubmission('sophinvest', { ts: now.toISOString(), form: 'elementor-429tek4b', status: 'mail_sent', ip, data: vals });
    return res.json({ success: true, data: { message: EL.success, data: [] } });
  } catch (e) {
    log({ level: 'error', event: 'mail_failed', site: 'sophinvest', form: 'elementor-429tek4b', err: e.message });
    return res.json({ success: false, data: { message: 'Server error. Form not sent.', errors: {}, data: [] } });
  }
});

app.get('/healthz', (_req, res) => res.type('text').send('ok'));
app.use((_req, res) => res.status(404).type('text').send('Not found'));

if (require.main === module) {
  const port = parseInt(env.PORT || '3000', 10);
  app.listen(port, () => log({ event: 'listening', port, recaptchaMode: RECAPTCHA_MODE, testRecipient: TEST_RECIPIENT ? 'set' : 'off', introMode: INTRO_MODE, forms: Object.keys(forms) }));
}
module.exports = { app };
