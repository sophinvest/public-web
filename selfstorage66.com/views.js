// SelfStorage66.com pages, "Clean Light" design (SOP-12979, chosen by Jean from the SOP-12976 comparison).
// Rules: no live occupancy or free-unit count on any public page; the unit site map is tenant-only (portal);
// the rate is $149/month (SOP-12994); address stays as the live site had it until Jean answers.
const fs = require("fs");
const path = require("path");
const { esc } = require("./lib");
const { siteMapSvg, unitNumber } = require("./sitemap");
let release = { build: 'local', sha: 'local' };
try { release = require('./release.json'); } catch {}
const buildFooter = () => `<div class="wrap fine">Build #${esc(release.build)} (${esc(release.sha.slice(0, 7))})</div>`;
const PHONE = "505-375-3883", TEL = "tel:+15053753883";
const ADDRESS = "1943 Old US 66 (NM 333), Edgewood, NM 87015"; // Jean, SOP-12979: Old US 66 is how it is known; NM 333 in parentheses so people with that address find it
const asset = (f) => fs.readFileSync(path.join(__dirname, "illustrations", f), "utf8");
const FRONT_SVG = asset("front.svg.frag"), ROW_SVG = asset("row.svg.frag");

const page = (title, body, active = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="preload" href="/assets/Inter-400.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/assets/site.css?v=${esc(release.sha)}"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"></head><body>
<header class="nav"><a class="brand" href="/"><i>66</i>SelfStorage66</a><nav><a${active === "home" ? ' class="on"' : ""} href="/">Rent a unit</a><a${active === "portal" ? ' class="on"' : ""} href="/portal">Tenant portal</a><a class="call" href="${TEL}">${PHONE}</a></nav></header>
${body}
<footer><div class="wrap"><span>Edgewood Center · ${esc(ADDRESS)}</span><a href="${TEL}">${PHONE}</a></div>${buildFooter()}</footer></body></html>`;

// The promises on this page follow the real switches: signupOn = SELF_SIGNUP_MODE is test/live (/rent exists), payEnabled = online payment is on.
function home({ rateText, errors = {}, values = {}, result, signupOn = false, payEnabled = false }) {
  const e = (k) => (errors[k] ? `<div class="err">${esc(errors[k])}</div>` : "");
  const v = (k) => esc(values[k] || "");
  const banner = result === "ok" ? `<div class="banner ok"><b>Request received.</b> We will call or email you to confirm a unit. This is a request, not a confirmed reservation, and no payment has been taken.</div>`
    : result === "fail" ? `<div class="banner warn"><b>We could not send your request just now.</b> Nothing was saved or sent. Please call <a href="${TEL}">${PHONE}</a>.</div>` : "";
  return page("SelfStorage66 · Edgewood Center self storage", `
<div class="wrap"><div class="hero"><div class="g"><div><span class="pill">Available now</span><h1>Storage units that are easy to reach.</h1><p>10×20 units in back of Edgewood Center on Old US 66. Drive along the left side of the building.</p>${signupOn ? `<p class="online"><b>Rent online, any time.</b> No office visit needed, and you can get to your unit any time of day.</p>` : `<p class="online"><b>Request a unit online, any time.</b> Lease your unit online and get access to it immediately</p>`}<p style="margin-top:22px"><a class="btn" href="${signupOn ? "/rent" : "#request"}">Get your unit now</a><a class="btn ghost" href="${TEL}">Call ${PHONE}</a></p></div>
<div class="art"><picture><source type="image/webp" srcset="/assets/img/storage-row-800.webp 800w, /assets/img/storage-row-1536.webp 1536w" sizes="(max-width: 640px) 100vw, 560px"><img src="/assets/img/storage-row-800.jpg" srcset="/assets/img/storage-row-800.jpg 800w, /assets/img/storage-row-1536.jpg 1536w" sizes="(max-width: 640px) 100vw, 560px" width="1536" height="1024" alt="Row of 10×20 storage units with white roll-up doors" loading="lazy" decoding="async"></picture><div class="cap">Illustration</div></div></div></div>
<div class="stats"><div><small>Unit size</small><b>10 × 20 ft</b></div><div><small>Floor area</small><b>200 sq ft</b></div><div><small>Monthly rate</small><b>${esc(rateText)}</b><span class="fine" style="display:block">plus $50 one-time cleaning deposit ($199 due at move-in). 6-month first term, then month to month.</span></div><div><small>Location</small><b>In back</b></div></div>
<section class="split"><div><h2>Behind the building, down the left-side drive</h2><p>Edgewood Center, ${esc(ADDRESS)}. The units are behind the retail building. Pull in along the left side and follow the drive back.</p></div><div>${ROW_SVG}<div class="legend" style="padding-top:6px">Illustration of the 10×20 unit row. Not a photograph.</div></div></section>
<section><h2>How renting works</h2><div class="steps">${signupOn ? `<div class="step"><div class="n">1</div><b>Rent online</b><p>Your details and desired move-in date.</p></div><div class="step"><div class="n">2</div><b>Sign your lease</b><p>Review and sign the rental agreement on the site.</p></div>` : `<div class="step"><div class="n">1</div><b>Send a request</b><p>Your details and desired move-in date.</p></div><div class="step"><div class="n">2</div><b>We confirm</b><p>We confirm availability and send the rental agreement.</p></div>`}<div class="step"><div class="n">3</div>${payEnabled ? "<b>Pay rent online</b><p>Tenants log in to the portal to see their unit and pay rent.</p>" : "<b>Log in to see your unit and balance</b><p>Tenants log in to the portal to see their unit and balance.</p>"}</div></div><p class="note">Bring your own lock. We do not provide locks.</p></section>
<section id="request"><h2>Get your unit now</h2>${banner}<div class="formwrap"><form method="post" action="/book" class="form" novalidate>
<div class="row"><div><label for="name">Full name</label><input id="name" name="name" value="${v("name")}" required>${e("name")}</div>
<div><label for="phone">Phone</label><input id="phone" name="phone" type="tel" value="${v("phone")}" required>${e("phone")}</div></div>
<label for="email">Email</label><input id="email" name="email" type="email" value="${v("email")}" required>${e("email")}
<label for="moveIn">Desired move-in date <span class="opt">(optional)</span></label><input id="moveIn" name="moveIn" type="date" value="${v("moveIn")}">${e("moveIn")}
<label for="notes">Notes <span class="opt">(optional)</span></label><textarea id="notes" name="notes" rows="3">${v("notes")}</textarea>
<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<button type="submit" class="btn">Send request</button>
<p class="fine">This form sends a request. It does not reserve a unit or charge you. We confirm availability and send the rental agreement.</p></form></div></section>
<section><p>Already renting? <a href="/portal"><b>Log in to the tenant portal</b></a>.</p></section></div>`, "home");
}

function portalLogin({ error, info }) {
  return page("Tenant portal · SelfStorage66", `<div class="wrap"><div class="login"><h1>Tenant portal</h1><p class="sub">Log in to see your unit and pay rent</p>
${error ? `<div class="banner warn"><b>${esc(error)}</b></div>` : ""}${info ? `<div class="banner ok">${esc(info)}</div>` : ""}
<div class="formwrap"><form method="post" action="/portal/login" class="form" novalidate>
<label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="username">
<label for="password">Password</label><input id="password" name="password" type="password" required autocomplete="current-password">
<button type="submit" class="btn">Log in</button></form></div><p class="note">Accounts are created by our office when you rent a unit. If you rent from us and cannot log in, call <a href="${TEL}">${PHONE}</a>.</p></div></div>`, "portal");
}

const money = (c) => (c == null ? "Not available" : `$${(c / 100).toFixed(2)}`);
function portalHome({ tenant, payEnabled, flash, csrf }) {
  const rows = (tenant.payments || []).map((p) => `<tr><td>${esc(p.date)}</td><td>${money(p.amountCents)}</td><td>${esc(p.status)}</td></tr>`).join("");
  const due = tenant.balanceCents;
  const unitNo = unitNumber(tenant.unit);
  // Tenant-protected map: highlights only this tenant's own unit; never shows occupancy to tenants.
  const map = unitNo ? `<div class="card mapcard"><h2>Where your unit is</h2>${siteMapSvg({ highlight: unitNo })}<p class="legend">Your unit is highlighted. Enter from Old US 66 and follow the drive up the left side. Schematic, not to scale.</p></div>` : "";
  const pending = !tenant.unit && tenant.pendingSignupId ? `<div class="banner warn" style="margin-top:16px"><b>Your lease is not signed yet.</b> <a href="/rent/sign/${esc(tenant.pendingSignupId)}">Continue signing</a>. Your unit number appears here once the signed lease comes back.</div>` : "";
  const movein = unitNo ? `<div class="card"><h2>Move-in</h2><ol class="fine" style="margin:0;padding-left:18px;line-height:1.7"><li>Enter from Old US 66 and drive along the left side of the retail building to the storage area in back.</li><li>Find door <b>${esc(tenant.unit)}</b> on the map above.</li><li>Put your own lock on unit ${esc(tenant.unit)}. Put only one lock on the unit (lease paragraph 6).</li><li>The dumpster in the storage area is for the retail suites only (lease paragraph 13).</li><li>Pay rent here in the tenant portal, due on the 1st of each month.</li></ol><p class="legend">Questions? Call ${PHONE}.</p></div>` : "";
  return page("Your account · SelfStorage66", `<div class="wrap portal"><h1>Your account</h1>${pending}<p class="sub" style="color:var(--mute);margin:0">${esc(tenant.name || tenant.email)}</p>
${flash ? `<div class="banner ok" style="margin-top:16px">${esc(flash)}</div>` : ""}
<div class="kv"><div><small>Unit</small><b>${esc(tenant.unit || "Not yet assigned")}</b></div><div><small>Monthly rent</small><b>${money(tenant.rentCents)}</b></div><div><small>Balance due</small><b>${money(due)}</b></div></div>
<div class="card"><p class="legend" style="margin-top:0">Balance is entered by our office and may not include very recent payments.</p>
${payEnabled && due > 0 ? `<form method="post" action="/portal/pay"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit" class="btn">Pay ${money(due)} securely</button></form>`
 : `<button class="btn" disabled>Pay online</button><p class="fine">${payEnabled ? "Nothing is due right now." : "Online payment is not switched on yet. No payment can be taken on this page. Please call " + PHONE + " to pay."}</p>`}</div>
<div class="card"><h2>Before you go to your unit</h2><p style="margin:0">Bring your own lock. We do not provide locks.</p></div>
${map}
${movein}
<div class="card"><h2>Payment history</h2>${rows ? `<div class="table-scroll"><table><tr><th>Date</th><th>Amount</th><th>Status</th></tr>${rows}</table></div>` : "<p>No payments recorded through this portal yet.</p>"}</div>
<form method="post" action="/portal/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit" class="btn ghost" style="margin:0">Log out</button></form></div>`, "portal");
}

// ── Online self sign-up (SOP-12980). Only reachable when SELF_SIGNUP_MODE is "test" or "live". ──
function rentPage({ mode, errors = {}, values = {}, error, rateText }) {
  const e = (k) => (errors[k] ? `<div class="err">${esc(errors[k])}</div>` : "");
  const v = (k) => esc(values[k] || "");
  const test = mode === "test" ? `<div class="banner warn"><b>Test mode.</b> Payment is simulated on the next screen. Nothing is charged; availability stays hidden until you complete that step.</div>` : "";
  return page("Rent a unit online · SelfStorage66", `<div class="wrap"><div class="login" style="max-width:720px"><h1>Rent a unit online</h1><p class="sub">Four short steps: your details, payment, pick your unit on the map and sign your lease, then see your unit.</p>
${test}${error ? `<div class="banner warn"><b>${esc(error)}</b></div>` : ""}
<div class="formwrap"><form method="post" action="/rent" class="form" novalidate>
<label for="size">Unit size</label><select id="size" name="size"><option value="10x20">10 × 20 ft (200 sq ft) · ${esc(rateText)}</option></select>
<div class="row"><div><label for="name">Full name</label><input id="name" name="name" value="${v("name")}" required autocomplete="name">${e("name")}</div>
<div><label for="phone">Phone</label><input id="phone" name="phone" type="tel" value="${v("phone")}" required autocomplete="tel">${e("phone")}</div></div>
<label for="email">Email</label><input id="email" name="email" type="email" value="${v("email")}" required autocomplete="email">${e("email")}
<label for="street">Mailing address</label><input id="street" name="street" value="${v("street")}" required autocomplete="address-line1" placeholder="Street">${e("street")}
<div class="row"><div><label for="city">City</label><input id="city" name="city" value="${v("city")}" required autocomplete="address-level2">${e("city")}</div>
<div><label for="state">State</label><input id="state" name="state" value="${v("state")}" maxlength="2" required autocomplete="address-level1" placeholder="NM">${e("state")}</div>
<div><label for="zip">ZIP</label><input id="zip" name="zip" value="${v("zip")}" maxlength="5" required autocomplete="postal-code">${e("zip")}</div></div>
<label for="items">What will you store?</label><input id="items" name="items" value="${v("items")}" required placeholder="For example: furniture, boxes, garden tools">${e("items")}
<label for="moveIn">Move-in date <span class="opt">(optional, default today)</span></label><input id="moveIn" name="moveIn" type="date" value="${v("moveIn")}">${e("moveIn")}
<h2 style="margin:22px 0 4px;font-size:18px">Create your tenant login</h2>
<div class="row"><div><label for="password">Password</label><input id="password" name="password" type="password" required autocomplete="new-password">${e("password")}</div>
<div><label for="password2">Repeat password</label><input id="password2" name="password2" type="password" required autocomplete="new-password">${e("password2")}</div></div>
<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<div class="card" style="margin:18px 0"><b>Payment</b><p class="fine" style="margin:6px 0 0">${mode === "test" ? "Complete the $199 test payment on the next screen (no charge)." : "Pay first month and the $50 cleaning deposit here."} You pick your unit on the next screen.</p></div>
<button type="submit" class="btn">Continue to payment</button>
<p class="fine">Next pay $199 ($149 first month + $50 cleaning deposit), then pick your unit and sign the lease. Your unit is held for 60 minutes while you sign. You never need to send us an email.</p></form></div></div></div>`, "home");
}

// Step after the details (and payment, when it comes first): the tenant picks a free unit on the map (SOP-12993).
// Free/rented is shown only here. `free` is { "S5": adminUnitId } or null when the map could not load (automatic fallback).
function pickPage({ siteId, free, error, mode }) {
  const test = mode === "test" ? `<div class="banner warn"><b>Test mode.</b> Payment completed (test — no charge).</div>` : "";
  const err = error ? `<div class="banner warn"><b>${esc(error)}</b></div>` : "";
  if (!free) {
    return page("Choose your unit · SelfStorage66", `<div class="wrap"><div class="login" style="max-width:720px"><h1>Choose your unit</h1>${test}${err}
<p class="sub">We could not load the unit map just now. We can choose a free unit for you instead, or you can try the map again.</p>
<form method="post" action="/rent/pick/${esc(siteId)}"><button type="submit" class="btn">Choose a unit for me and continue</button></form>
<p><a href="/rent/pick/${esc(siteId)}">Try the map again</a></p><p class="note">Questions? Call <a href="${TEL}">${PHONE}</a>.</p></div></div>`, "home");
  }
  const occupancy = {};
  for (let n = 1; n <= 20; n++) occupancy[n] = free["S" + n] ? "free" : "rented";
  const labels = Object.keys(free).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const opts = labels.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join("");
  return page("Choose your unit · SelfStorage66", `<div class="wrap"><h1 style="margin-top:28px">Choose your unit</h1>
<p class="sub" style="color:var(--mute)">Click a free unit on the map. Your unit is held for you while you sign your lease. Greyed units are taken.</p>${test}${err}
<div class="card mapcard"><form method="post" action="/rent/pick/${esc(siteId)}" id="pickform"><input type="hidden" name="unit" id="pickunit" value="">
${labels.length ? siteMapSvg({ occupancy, pick: true }) : ""}
<p class="legend"><span style="color:#1f8a84;font-weight:700">Outlined</span> = free, click to choose · <span style="color:#7d8b98;font-weight:700">grey</span> = taken. Enter from Old US 66 and follow the drive up the left side. Schematic, not to scale.</p>
${labels.length ? `<noscript><label for="unitsel">Or pick from the list</label></noscript><div class="row"><div><label for="unitsel">Or pick from the list</label><select id="unitsel">${opts}</select></div><div><button type="button" class="btn" id="pickbtn" style="margin-top:22px">Choose this unit and continue</button></div></div>` : `<div class="banner warn"><b>No unit is free right now.</b> Please call <a href="${TEL}">${PHONE}</a>.</div>`}
</form></div>
<script>(function(){var f=document.getElementById("pickform"),i=document.getElementById("pickunit"),s=document.getElementById("unitsel"),b=document.getElementById("pickbtn");
function go(u){i.value=u;f.submit();}
Array.prototype.forEach.call(document.querySelectorAll("g.pick"),function(g){g.addEventListener("click",function(){go(g.getAttribute("data-unit"));});g.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();go(g.getAttribute("data-unit"));}});});
if(b&&s)b.addEventListener("click",function(){go(s.value);});})();</script></div>`, "home");
}

function paymentPage({ siteId, mode }) {
  return page("Payment · SelfStorage66", `<div class="wrap"><div class="login"><h1>Payment before choosing your unit</h1>
<p class="sub">$199 move-in payment: $149 first month + $50 cleaning deposit.</p>
<p>After payment you can see available units, choose one and sign your lease. Your chosen unit is held for 60 minutes. If you do not sign in time, it is released and any real payment is flagged for a refund.</p>
${mode === "test" ? `<div class="banner warn"><b>Local test only.</b> This simulates payment. No money is charged.</div><form method="post" action="/rent/payment/${esc(siteId)}"><button class="btn" type="submit">Complete test payment — $199 (no charge)</button></form>` : `<p>Online payment is not connected yet. Please call ${PHONE}.</p>`}
</div></div>`, "home");
}

function signPage({ siteId, embedUrl, signingUrl, holdUntil, mode }) {
  return page("Sign your lease · SelfStorage66", `<div class="wrap"><h1 style="margin-top:28px">Sign your lease</h1>
<p class="sub" style="color:var(--mute)">Read the lease, fill in the boxes and sign. Your unit is held until ${esc(holdUntil)}. When you finish, your unit number appears here.</p>
${mode === "test" ? `<div class="banner warn"><b>Test mode.</b> Payment completed (test — no charge).</div>` : ""}
<div class="card" style="padding:0;overflow:hidden"><iframe title="Sign your lease" src="${esc(embedUrl)}" style="width:100%;height:80vh;min-height:620px;border:0" allow="clipboard-write"></iframe></div>
<p class="fine">Trouble with the signing screen? <a href="${esc(signingUrl)}" target="_blank" rel="noopener">Open it in its own page</a>, or call <a href="${TEL}">${PHONE}</a>. <a href="/rent/done/${esc(siteId)}">I have finished signing</a></p></div>`, "home");
}

function rentMessage({ title, message, link }) {
  return page(title + " · SelfStorage66", `<div class="wrap"><div class="login"><h1>${esc(title)}</h1><p class="sub">${esc(message)}</p>${link ? `<p><a class="btn" href="${esc(link.href)}">${esc(link.text)}</a></p>` : ""}<p class="note">Questions? Call <a href="${TEL}">${PHONE}</a>.</p></div></div>`, "home");
}

module.exports = { home, portalLogin, portalHome, page, rentPage, pickPage, signPage, rentMessage, paymentPage, buildFooter };
