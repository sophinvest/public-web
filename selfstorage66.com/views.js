const { esc } = require("./lib");
const PHONE = "505-375-3883", TEL = "tel:+15053753883";
const CSS = `
:root{--navy:#1c2b4b;--cream:#f6f0df;--rust:#b4452a;--ink:#1b1b1b}
*{box-sizing:border-box}body{margin:0;font-family:Georgia,'Times New Roman',serif;background:var(--cream);color:var(--ink);line-height:1.5}
a{color:var(--rust)}header,footer{background:var(--navy);color:var(--cream);padding:14px 20px}
header{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
header .brand{font-size:1.2rem;font-weight:bold;letter-spacing:.08em;text-transform:uppercase}
header a{color:var(--cream);text-decoration:none;margin-left:16px}header .phone{font-weight:bold}
.band{background:var(--navy);color:var(--cream);padding:40px 20px;text-align:center}
.band h1{margin:0 0 6px;font-size:2.2rem;letter-spacing:.06em;text-transform:uppercase}.band p{margin:4px 0;font-size:1.1rem}
.avail{display:inline-block;background:var(--rust);color:#fff;padding:8px 22px;margin-top:14px;font-weight:bold;letter-spacing:.1em;text-transform:uppercase;border:3px solid var(--cream)}
main{max-width:860px;margin:0 auto;padding:24px 20px}h2{color:var(--navy);border-bottom:3px solid var(--rust);padding-bottom:4px}
.card{background:#fff;border:2px solid var(--navy);padding:18px;margin:16px 0}
label{display:block;margin:12px 0 4px;font-weight:bold}input,textarea{width:100%;padding:10px;border:1px solid #888;font:inherit}
button,.btn{background:var(--rust);color:#fff;border:0;padding:12px 24px;font:inherit;font-weight:bold;cursor:pointer;text-decoration:none;display:inline-block;margin-top:14px}
button[disabled]{background:#999;cursor:not-allowed}.err{color:#a00000;font-weight:bold}.note{background:#fff3cd;border:1px solid #c9a227;padding:10px;margin:12px 0}
.ok{background:#e4f3e4;border:1px solid #3a8a3a;padding:10px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:8px;text-align:left}
footer{text-align:center;font-size:.9rem}`;
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header><span class="brand">SelfStorage66</span><span><a href="/">Rent a unit</a><a href="/portal">Tenant portal</a><a class="phone" href="${TEL}">${PHONE}</a></span></header>${body}
<footer>Edgewood Center · 1943 E Hwy 333, Edgewood, NM · Route 66 · <a style="color:#f6f0df" href="${TEL}">${PHONE}</a></footer></body></html>`;

function home({ rateText, errors = {}, values = {}, result }) {
  const e = (k) => (errors[k] ? `<div class="err">${esc(errors[k])}</div>` : "");
  const v = (k) => esc(values[k] || "");
  const banner = result === "ok" ? `<div class="ok"><b>Request received.</b> We will call or email you to confirm a unit. This is a request, not a confirmed reservation, and no payment has been taken.</div>`
    : result === "fail" ? `<div class="note"><b>We could not send your request just now.</b> Nothing was saved or sent. Please call <a href="${TEL}">${PHONE}</a>.</div>` : "";
  return page("SelfStorage66 · Edgewood Center self storage", `
<section class="band"><h1>Edgewood Center</h1><p>Self storage · 10×20 units · in back</p><span class="avail">Available now</span>
<p style="margin-top:18px">Call <a style="color:#fff" href="${TEL}"><b>${PHONE}</b></a></p></section>
<main><h2>10×20 storage units</h2>
<div class="card"><p><b>Unit size:</b> 10 ft × 20 ft (200 sq ft), located in the back of Edgewood Center.</p>
<p><b>Monthly rate:</b> ${esc(rateText)}</p><p><b>Address:</b> Edgewood Center, 1943 E Hwy 333, Edgewood, NM (Route 66).</p></div>
<h2>Request a unit</h2>${banner}
<form method="post" action="/book" class="card"><p>Send us your details and we will confirm availability and the rental agreement. This form sends a request; it does not reserve a unit or charge you.</p>
<label for="name">Full name</label><input id="name" name="name" value="${v("name")}" required>${e("name")}
<label for="email">Email</label><input id="email" name="email" type="email" value="${v("email")}" required>${e("email")}
<label for="phone">Phone</label><input id="phone" name="phone" type="tel" value="${v("phone")}" required>${e("phone")}
<label for="moveIn">Desired move-in date (optional)</label><input id="moveIn" name="moveIn" type="date" value="${v("moveIn")}">${e("moveIn")}
<label for="notes">Notes (optional)</label><textarea id="notes" name="notes" rows="3">${v("notes")}</textarea>
<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<button type="submit">Send request</button></form>
<p>Already renting? <a href="/portal">Log in to the tenant portal</a> to see your unit and pay rent.</p></main>`);
}

function portalLogin({ error, info }) {
  return page("Tenant portal · SelfStorage66", `<section class="band"><h1>Tenant portal</h1><p>Log in to see your unit and pay rent</p></section><main>
${error ? `<div class="err card">${esc(error)}</div>` : ""}${info ? `<div class="note">${esc(info)}</div>` : ""}
<form method="post" action="/portal/login" class="card"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="username">
<label for="password">Password</label><input id="password" name="password" type="password" required autocomplete="current-password"><button type="submit">Log in</button></form>
<p class="note">Accounts are created by our office when you rent a unit. If you rent from us and cannot log in, call <a href="${TEL}">${PHONE}</a>.</p></main>`);
}

const money = (c) => (c == null ? "Not available" : `$${(c / 100).toFixed(2)}`);
function portalHome({ tenant, payEnabled, flash }) {
  const rows = (tenant.payments || []).map((p) => `<tr><td>${esc(p.date)}</td><td>${money(p.amountCents)}</td><td>${esc(p.status)}</td></tr>`).join("");
  const due = tenant.balanceCents;
  return page("Your account · SelfStorage66", `<section class="band"><h1>Your account</h1><p>${esc(tenant.name || tenant.email)}</p></section><main>
${flash ? `<div class="note">${esc(flash)}</div>` : ""}
<h2>Your unit</h2><div class="card"><p><b>Unit:</b> ${esc(tenant.unit || "Not yet assigned")}</p><p><b>Monthly rent:</b> ${money(tenant.rentCents)}</p>
<p><b>Balance due:</b> ${money(due)}</p><p style="font-size:.9rem">Balance is entered by our office and may not include very recent payments.</p>
${payEnabled && due > 0 ? `<form method="post" action="/portal/pay"><button type="submit">Pay ${money(due)} securely</button></form>`
 : `<button disabled>Pay online</button><p class="note">${payEnabled ? "Nothing is due right now." : "Online payment is not switched on yet. No payment can be taken on this page. Please call " + PHONE + " to pay."}</p>`}</div>
<h2>Payment history</h2><div class="card">${rows ? `<table><tr><th>Date</th><th>Amount</th><th>Status</th></tr>${rows}</table>` : "<p>No payments recorded through this portal yet.</p>"}</div>
<form method="post" action="/portal/logout"><button type="submit">Log out</button></form></main>`);
}
module.exports = { home, portalLogin, portalHome, page };
