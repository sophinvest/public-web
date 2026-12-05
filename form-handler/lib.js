'use strict';
// Pure helpers for the form handler (no network, no env), kept separate so they can be unit tested.

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const TEL_RE = /^[+]?[0-9()./ \-]*$/;

function fieldValue(raw) {
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean).join(', ');
  return raw === undefined || raw === null ? '' : String(raw).trim();
}

// Contact Form 7 server-side validation: required, email, tel, url, number, radio membership.
function validateFields(fields, posted, messages) {
  const invalid = [];
  for (const f of fields) {
    const v = fieldValue(posted[f.name]);
    let msg = null;
    if (f.required && v === '') msg = messages.invalid_required;
    else if (v !== '') {
      if (f.type === 'email' && !EMAIL_RE.test(v)) msg = messages.invalid_email;
      else if (f.type === 'tel' && !TEL_RE.test(v)) msg = messages.invalid_tel;
      else if (f.type === 'url') {
        try { const u = new URL(v); if (!/^https?:$/.test(u.protocol) && u.protocol !== 'ftp:') msg = messages.invalid_url; } catch { msg = messages.invalid_url; }
      } else if (f.type === 'number' && !/^-?\d+(\.\d+)?$/.test(v)) msg = messages.invalid_number;
      else if ((f.type === 'radio' || f.type === 'select') && f.options && f.options.length && !f.options.includes(v)) msg = messages.invalid_required;
    }
    if (msg) invalid.push({ name: f.name, message: msg });
  }
  return invalid;
}

// Replaces [tag] with posted values. With excludeBlank, a line whose tags are all blank is dropped (CF7 "Exclude lines with blank mail-tags").
function renderTemplate(tpl, posted, excludeBlank) {
  const tagRe = /\[([\w-]+)\]/g;
  const sub = (s) => s.replace(tagRe, (m, name) => (Object.prototype.hasOwnProperty.call(posted, name) ? fieldValue(posted[name]) : m));
  if (!excludeBlank) return sub(tpl);
  const keep = [];
  for (const line of tpl.split('\n')) {
    const names = [...line.matchAll(tagRe)].map((m) => m[1]).filter((n) => Object.prototype.hasOwnProperty.call(posted, n));
    if (names.length && names.every((n) => fieldValue(posted[n]) === '')) continue;
    keep.push(sub(line));
  }
  return keep.join('\n');
}

function parseAddress(s) {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/.exec(s);
  if (m) return { name: (m[1] || '').trim(), address: m[2].trim() };
  return { name: '', address: s.trim() };
}

function parseHeaders(block) {
  const out = {};
  for (const line of (block || '').split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

function stripCrlf(s) { return String(s).replace(/[\r\n]+/g, ' '); }

// Builds the nodemailer message the way WordPress + Easy WP SMTP did: CF7 mail template, then the plugin's forced From address.
function buildCf7Mail(form, site, posted, testRecipient) {
  const m = form.mail;
  const subject = stripCrlf(renderTemplate(m.subject, posted, false));
  const body = renderTemplate(m.body, posted, m.exclude_blank);
  const sender = parseAddress(stripCrlf(renderTemplate(m.sender, posted, false)));
  const fromName = sender.name && !/^wordpress@/i.test(sender.name) ? sender.name : site.from.name;
  const fromAddr = site.from.forced ? site.from.email : sender.address;
  const hdr = parseHeaders(renderTemplate(m.additional_headers || '', posted, false));
  const msg = {
    from: { name: fromName, address: fromAddr },
    to: testRecipient || stripCrlf(renderTemplate(m.recipient, posted, false)),
    subject,
  };
  if (hdr['reply-to']) msg.replyTo = stripCrlf(hdr['reply-to']);
  if (m.use_html) msg.html = body; else msg.text = body;
  return msg;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { validateFields, renderTemplate, parseAddress, parseHeaders, buildCf7Mail, fieldValue, escapeHtml, stripCrlf, EMAIL_RE };
