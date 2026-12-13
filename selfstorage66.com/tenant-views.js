// Shared login, password and canonical lease projection; reuse the existing Clean Light stylesheet.
const { esc } = require('./lib');
const V = require('./views');
let release = { build: 'local', sha: 'local' };
try { release = require('./release.json'); } catch {}
const csrfInput = csrf => `<input type="hidden" name="csrf" value="${esc(csrf)}">`;
function page(title, body, profile) {
  if (profile.hub) return require('./hub-views').page(title, body);
  let html = V.page(title + ' · ' + profile.name, body, 'portal');
  if (!profile.storage) html = html.replace(/<header[\s\S]*?<\/header>/, '<header class="nav"><a class="brand" href="/portal">Sophinvest</a><nav><a class="on" href="/portal">Tenant portal</a></nav></header>')
    .replace(/<footer>[\s\S]*?<\/footer>/, '<footer><div class="wrap"><span>Sophinvest · Tenant portal</span></div></footer>');
  return profile.storage ? html : html.replace('</footer>', V.buildFooter() + '</footer>');
}
function login({ profile, csrf, error, info }) {
  return page('Tenant portal', `<div class="wrap"><div class="login"><h1>Tenant portal</h1><p class="sub">Log in to see your leases and balances.</p>
${error ? `<div role="alert" class="banner warn">${esc(error)}</div>` : ''}${info ? `<div class="banner ok">${esc(info)}</div>` : ''}
<div class="formwrap"><form method="post" action="/portal/login" class="form">${csrfInput(csrf)}
<label for="email">Email</label><input id="email" name="email" type="email" maxlength="254" required autocomplete="username">
<label for="password">Password</label><input id="password" name="password" type="password" maxlength="256" required autocomplete="current-password">
<button class="btn" type="submit">Log in</button></form></div><p class="note">Use the email address on your lease. To set or reset your password, ask our office for a password link.</p></div></div>`, profile);
}
function password({ profile, csrf, error }) {
  return page('Set your password', `<script src="/assets/tenant-token.js?v=${esc(release.sha)}"></script><script src="/assets/tenant-password.js?v=${esc(release.sha)}"></script><div class="wrap"><div class="login"><h1>Set your password</h1>
<p class="sub">Choose a password with 12–256 characters.</p>${error ? `<div role="alert" class="banner warn">${esc(error)}</div>` : ''}
<noscript><p>This password form needs JavaScript to protect your link. Please enable it and reopen the original link.</p></noscript><p id="save-error" role="alert" class="banner warn" hidden></p><p id="link-error" class="banner warn" hidden>This link is missing or invalid. Please ask our office for a new link.</p>
<div class="formwrap"><form id="password-form" method="post" action="/set-password" class="form">${csrfInput(csrf)}<input type="hidden" name="token" id="password-token">
<label for="password">New password</label><input id="password" name="password" type="password" minlength="12" maxlength="256" required autocomplete="new-password">
<label for="password2">Repeat password</label><input id="password2" name="password2" type="password" minlength="12" maxlength="256" required autocomplete="new-password">
<button type="submit" class="btn">Save password</button></form></div><p><a href="/portal">Back to login</a></p></div></div>`, profile);
}
function handoff({ profile, csrf }) {
  return page('Signing you in', `<script src="/assets/tenant-handoff.js?v=${esc(release.sha)}"></script><div class="wrap"><div class="login"><h1>Signing you in</h1><p id="handoff-status" role="status">Opening your tenant portal…</p><form id="handoff-form" action="/portal/handoff" method="post">${csrfInput(csrf)}</form><noscript>Enable JavaScript to finish signing in, or <a href="/portal">log in here</a>.</noscript><a href="/portal">Back to login</a></div></div>`, profile);
}
function chooser({ portals, profile, csrf }) {
  return page('Choose your portal', `<div class="wrap portal"><h1>Choose your portal</h1><p class="sub">Your account has units in more than one portal. Choose where to go.</p><div class="cards">${portals.map(p => `<section class="card portal-choice"><h2>${esc(p.host === 'selfstorage66.com' ? 'SelfStorage66' : 'Sophinvest tenant portal')}</h2><p>${esc(p.host)}</p><ul>${p.units.map(u => `<li>${esc(u.propertyAddress)} · Unit ${esc(u.unitLabel)}</li>`).join('')}</ul><form action="/portal/select" method="post">${csrfInput(csrf)}<input type="hidden" name="host" value="${esc(p.host)}"><button class="btn" type="submit">Open ${esc(p.host === 'selfstorage66.com' ? 'storage portal' : 'tenant portal')}</button></form></section>`).join('')}</div><form action="/portal/logout" method="post">${csrfInput(csrf)}<button class="btn ghost" type="submit">Log out</button></form></div>`, profile);
}
// Admin money values are decimal strings: display them without recomputing accounting.
const money = value => typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? '$' + esc(value) : 'Not available';
function rentSchedule(value) {
  if (!Array.isArray(value)) return 'Not available';
  return value.map(row => `<span class="rent-step">${esc(row.start_date || 'Start date unavailable')}: ${money(row.amount)}</span>`).join('') || 'Not available';
}
function overview({ data, profile, csrf }) {
  const leases = data.leases.map(lease => `<article class="card lease"><h2>${esc(lease.propertyAddress || 'Property')}</h2><p>Unit ${esc(lease.unitLabel || 'Not available')} · ${esc(lease.status)}</p>
<p>${esc(lease.startDate || 'Start date unavailable')} – ${esc(lease.endDate || 'Ongoing')}</p>
<div class="kv"><div><small>Balance due</small><b>${money(lease.balanceDue)}</b></div><div><small>Deposit held</small><b>${money(lease.depositHeld)}</b></div><div><small>Rent schedule</small><span>${rentSchedule(lease.rentSchedule)}</span></div></div>
<h3>Ledger</h3>${lease.ledger?.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Lease ledger"><table><thead><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead><tbody>${lease.ledger.map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.description)}</td><td>${money(row.debit)}</td><td>${money(row.credit)}</td><td>${money(row.balance)}</td></tr>`).join('')}</tbody></table></div>` : '<p>No ledger entries available.</p>'}</article>`).join('');
  return page('Your account', `<div class="wrap portal"><h1>Your account</h1><p class="sub">${esc(data.name || data.email)}</p>${data.multiplePortals ? '<p><a href="/portal">Choose another portal</a></p>' : ''}${leases || '<div class="card"><p>No leases are currently available for this account.</p></div>'}
<form method="post" action="/portal/logout">${csrfInput(csrf)}<button type="submit" class="btn ghost">Log out</button></form></div>`, profile);
}
function message({ profile, text }) { return page('Tenant portal', `<div class="wrap"><div class="login"><h1>Tenant portal</h1><p role="alert">${esc(text)}</p><a href="/portal">Try again</a></div></div>`, profile); }
module.exports = { login, password, overview, message, chooser, handoff, release, money };
