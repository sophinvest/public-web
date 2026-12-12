// SelfStorage66.com pages, "Clean Light" design (SOP-12979, chosen by Jean from the SOP-12976 comparison).
// Rules: no live occupancy or free-unit count on any public page; the unit site map is tenant-only (portal);
// the rate always reads "Call for current rate" until Jean sets one; address stays as the live site had it until Jean answers.
const fs = require("fs");
const path = require("path");
const { esc } = require("./lib");
const { siteMapSvg, unitNumber } = require("./sitemap");
const PHONE = "505-375-3883", TEL = "tel:+15053753883";
const ADDRESS = "1943 Old US 66 (NM 333), Edgewood, NM 87015"; // Jean, SOP-12979: Old US 66 is how it is known; NM 333 in parentheses so people with that address find it
const asset = (f) => fs.readFileSync(path.join(__dirname, "illustrations", f), "utf8");
const FRONT_SVG = asset("front.svg.frag"), ROW_SVG = asset("row.svg.frag");

const page = (title, body, active = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="preload" href="/assets/Inter-400.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/assets/site.css"></head><body>
<header class="nav"><a class="brand" href="/"><i>66</i>SelfStorage66</a><nav><a${active === "home" ? ' class="on"' : ""} href="/">Rent a unit</a><a${active === "portal" ? ' class="on"' : ""} href="/portal">Tenant portal</a><a class="call" href="${TEL}">${PHONE}</a></nav></header>
${body}
<footer><div class="wrap"><span>Edgewood Center · ${esc(ADDRESS)}</span><a href="${TEL}">${PHONE}</a></div></footer></body></html>`;

function home({ rateText, errors = {}, values = {}, result }) {
  const e = (k) => (errors[k] ? `<div class="err">${esc(errors[k])}</div>` : "");
  const v = (k) => esc(values[k] || "");
  const banner = result === "ok" ? `<div class="banner ok"><b>Request received.</b> We will call or email you to confirm a unit. This is a request, not a confirmed reservation, and no payment has been taken.</div>`
    : result === "fail" ? `<div class="banner warn"><b>We could not send your request just now.</b> Nothing was saved or sent. Please call <a href="${TEL}">${PHONE}</a>.</div>` : "";
  return page("SelfStorage66 · Edgewood Center self storage", `
<div class="wrap"><div class="hero"><div class="g"><div><span class="pill">Available now</span><h1>Storage units that are easy to reach.</h1><p>10×20 units in back of Edgewood Center on Old US 66. Drive along the left side of the building.</p><p class="online"><b>Rent online, any time.</b> No office visit needed, and you can get to your unit any time of day.</p><p style="margin-top:22px"><a class="btn" href="#request">Get your unit now</a><a class="btn ghost" href="${TEL}">Call ${PHONE}</a></p></div>
<div class="art">${FRONT_SVG}<div class="cap">Illustration, not a photograph</div></div></div></div>
<div class="stats"><div><small>Unit size</small><b>10 × 20 ft</b></div><div><small>Floor area</small><b>200 sq ft</b></div><div><small>Monthly rate</small><b>${esc(rateText)}</b></div><div><small>Location</small><b>In back</b></div></div>
<section class="split"><div><h2>Behind the building, down the left-side drive</h2><p>Edgewood Center, ${esc(ADDRESS)}. The units are behind the retail building. Pull in along the left side and follow the drive back.</p></div><div>${ROW_SVG}<div class="legend" style="padding-top:6px">Illustration of the 10×20 unit row. Not a photograph.</div></div></section>
<section><h2>How renting works</h2><div class="steps"><div class="step"><div class="n">1</div><b>Send a request</b><p>Your details and desired move-in date.</p></div><div class="step"><div class="n">2</div><b>We confirm</b><p>We confirm availability and send the rental agreement.</p></div><div class="step"><div class="n">3</div><b>Pay rent online</b><p>Tenants log in to the portal to see their unit and pay rent.</p></div></div><p class="note">Bring your own lock. We do not provide locks.</p></section>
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
function portalHome({ tenant, payEnabled, flash }) {
  const rows = (tenant.payments || []).map((p) => `<tr><td>${esc(p.date)}</td><td>${money(p.amountCents)}</td><td>${esc(p.status)}</td></tr>`).join("");
  const due = tenant.balanceCents;
  const unitNo = unitNumber(tenant.unit);
  // Tenant-protected map: highlights only this tenant's own unit; never shows occupancy to tenants.
  const map = unitNo ? `<div class="card mapcard"><h2>Where your unit is</h2>${siteMapSvg({ highlight: unitNo })}<p class="legend">Your unit is highlighted. Enter from Old US 66 and follow the drive up the left side. Schematic, not to scale.</p></div>` : "";
  return page("Your account · SelfStorage66", `<div class="wrap portal"><h1>Your account</h1><p class="sub" style="color:var(--mute);margin:0">${esc(tenant.name || tenant.email)}</p>
${flash ? `<div class="banner ok" style="margin-top:16px">${esc(flash)}</div>` : ""}
<div class="kv"><div><small>Unit</small><b>${esc(tenant.unit || "Not yet assigned")}</b></div><div><small>Monthly rent</small><b>${money(tenant.rentCents)}</b></div><div><small>Balance due</small><b>${money(due)}</b></div></div>
<div class="card"><p class="legend" style="margin-top:0">Balance is entered by our office and may not include very recent payments.</p>
${payEnabled && due > 0 ? `<form method="post" action="/portal/pay"><button type="submit" class="btn">Pay ${money(due)} securely</button></form>`
 : `<button class="btn" disabled>Pay online</button><p class="fine">${payEnabled ? "Nothing is due right now." : "Online payment is not switched on yet. No payment can be taken on this page. Please call " + PHONE + " to pay."}</p>`}</div>
<div class="card"><h2>Before you go to your unit</h2><p style="margin:0">Bring your own lock. We do not provide locks.</p></div>
${map}
<div class="card"><h2>Payment history</h2>${rows ? `<table><tr><th>Date</th><th>Amount</th><th>Status</th></tr>${rows}</table>` : "<p>No payments recorded through this portal yet.</p>"}</div>
<form method="post" action="/portal/logout"><button type="submit" class="btn ghost" style="margin:0">Log out</button></form></div>`, "portal");
}
module.exports = { home, portalLogin, portalHome, page };
