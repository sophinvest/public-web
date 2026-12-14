// The Hub uses the existing Clean Light structure, stylesheet and type scale.
const { esc } = require('./lib');
const V = require('./views');
const C = require('./hub-config');
const contacts = () => C.contacts.map(c => `<p><b>${esc(c.name)}</b><br><a href="${esc(c.href)}">${esc(c.label)}</a></p>`).join('');
function page(title, body) {
  return V.page(title + ' · The Hub', body, 'home')
    .replace('<body>', '<body class="hub">')
    .replace(/<header[\s\S]*?<\/header>/, `<header class="nav"><a class="brand" href="/"><i>H</i>The Hub</a><nav><a class="on" href="/#offices">Offices</a><a class="on" href="/portal">Tenant portal</a></nav></header>`)
    .replace(/<footer>[\s\S]*?<\/footer>/, `<footer><div class="wrap"><span>The Hub · ${esc(C.address)}</span><a href="/#request">Contact the leasing office</a></div>${V.buildFooter()}</footer>`);
}
const money = value => value !== null && value !== undefined && /^\d+(\.\d+)?$/.test(String(value)) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(value)) + '/month' : 'Ask for rent';
const size = unit => unit.squareFeet === null ? 'Size not available' : esc(unit.squareFeet) + ' sq ft';
const state = unit => unit?.status === 'available' ? 'Available' : unit?.status === 'occupied' ? 'Occupied' : unit?.status === 'reserved' ? 'Reserved' : 'Status unavailable';
const rooms = [
  [1,221,22,94,133],[2,96,22,125,133],[3,1,22,67,85],[4,1,107,67,93],[5,1,200,67,37],
  [6,96,156,47,67],[7,143,156,47,67],[8,190,156,48,67],[9,238,156,47,67],
  [10,124,340,34,35],[11,159,305,477,92],
];
function floorPlan(units) {
  return `<svg class="hub-plan" viewBox="0 0 640 420" role="group" aria-labelledby="plan-title plan-desc"><title id="plan-title">The Hub floor plan</title><desc id="plan-desc">Schematic from the stored building plan, not to scale. Select a labelled office for live details. Kitchen and bathroom are shared. Other building suites are excluded.</desc>
<rect x="1" y="22" width="635" height="375" fill="#f3f5f7" stroke="#526577"/>
<rect x="316" y="22" width="158" height="253" fill="#e5e9ed"/><rect x="474" y="22" width="162" height="189" fill="#e5e9ed"/>
<text x="395" y="100" text-anchor="middle">Suite 2</text><text x="550" y="100" text-anchor="middle">Suite 1</text><text x="470" y="125" text-anchor="middle">Other building suites · not part of The Hub</text>
<path d="M69 22H95V224H315V253H1V238H69Z" fill="#fff"/><text x="180" y="243" text-anchor="middle">Shared hallway</text>
<rect x="159" y="254" width="119" height="50" fill="#fff4dc" stroke="#526577"/><text x="218" y="283" text-anchor="middle">Shared kitchen</text>
<rect x="279" y="254" width="36" height="50" fill="#fff4dc" stroke="#526577"/><text x="297" y="270" text-anchor="middle" class="small">Shared</text><text x="297" y="282" text-anchor="middle" class="small">bath</text>
${rooms.map(([n,x,y,w,h]) => {
 const unit = units.find(u => u.label === 'Hub ' + n), label = n < 10 ? 'Office ' + n : n === 10 ? 'Storage 10' : 'Warehouse 11';
 const available = unit?.status === 'available', status = state(unit);
 return `<a href="#office-${n}" class="hub-room ${available ? 'available' : unit?.status === 'occupied' ? 'occupied' : 'unknown'}" data-office="${n}" aria-label="${esc(label + ': ' + status)}"><title>${esc(label + ': ' + status + (unit ? ' · ' + unit.squareFeet + ' sq ft · ' + money(unit.marketRent) : ''))}</title><rect x="${x}" y="${y}" width="${w}" height="${h}"/><text x="${x+w/2}" y="${y+h/2-3}" text-anchor="middle">${n === 10 ? '10' : label}</text>${w > 60 ? `<text class="small" x="${x+w/2}" y="${y+h/2+15}" text-anchor="middle">${status}</text>` : ''}</a>`;
}).join('')}
<text x="320" y="414" text-anchor="middle">Schematic · not to scale · outside access to Office 1</text></svg>`;
}
function home({ units = [], unavailable = false, result, errors = {}, values = {}, csrf = '' }) {
 const available = units.filter(u => u.status === 'available');
 const err = key => errors[key] ? `<p class="err">${esc(errors[key])}</p>` : '';
 const input = key => esc(values[key] || '');
 const notice = result === 'ok' ? '<p class="banner ok" role="status">Request received. The leasing office will contact you. No office is held and no payment has been taken.</p>' : result === 'fail' ? '<p class="banner warn" role="alert">We could not send your request. Please try again shortly.</p>' : '';
 return page('Private offices in Winslow', `<main class="wrap"><div class="hero"><div class="g"><div><span class="pill">Private offices · Winslow, Arizona</span><h1>A place for your business to call home.</h1><p>Private, lockable offices for professional services, with a shared kitchen and bathroom.</p><p class="online">Office use for professional services at The Hub, Suite 3, ${esc(C.address)}.</p><p><a class="btn" href="#offices">Explore the offices</a><a class="btn ghost" href="#request">Request a viewing</a></p></div><div class="art hub-exterior"><img src="/assets/img/hub-exterior.webp" width="709" height="532" fetchpriority="high" alt="Brick exterior and front entrances at 601 West Desmond Street, home of The Hub"><div class="cap">The Hub at 601 West Desmond Street.</div></div></div></div>
<div class="stats"><div><small>Your space</small><b>Lockable office</b></div><div><small>Shared amenities</small><b>Kitchen &amp; bathroom</b></div><div><small>Use</small><b>Professional services</b></div><div><small>Location</small><b>Winslow, AZ</b></div></div>
<section id="photos" aria-labelledby="photos-title"><h2 id="photos-title">A look around The Hub</h2><p>Offices and shared spaces at 601 West Desmond Street.</p><div class="hub-gallery">
<figure><img src="/assets/img/hub-office.webp" width="719" height="540" loading="lazy" decoding="async" alt="Empty office with a tile floor, window and exterior door"><figcaption>Office space</figcaption></figure>
<figure><img src="/assets/img/hub-kitchen.webp" width="719" height="539" loading="lazy" decoding="async" alt="Shared kitchen with a refrigerator, sink and wooden cabinets"><figcaption>Shared kitchen</figcaption></figure>
<figure><img src="/assets/img/hub-bathroom.webp" width="719" height="539" loading="lazy" decoding="async" alt="Shared bathroom with a sink and toilet"><figcaption>Shared bathroom</figcaption></figure>
<figure><img src="/assets/img/hub-parking.webp" width="389" height="292" loading="lazy" decoding="async" alt="Empty parking spaces beside the brick building"><figcaption>Parking alongside the building</figcaption></figure>
</div></section>
<section id="offices"><h2>Available offices</h2><p>Availability and monthly market rent come from the current property records. A request does not reserve an office.</p><div id="hub-availability" aria-live="polite">${unavailable ? '<p class="banner warn" role="alert">Live availability is temporarily unavailable. Ask the leasing office for current details.</p>' : available.length ? `<div class="hub-cards">${available.map(u => `<article class="card"><span class="pill">Available</span><h3>${esc(u.label)}</h3><p>${size(u)} · <b>${esc(money(u.marketRent))}</b></p><a href="#request" data-request-unit="${esc(u.id)}">Ask about this office</a></article>`).join('')}</div>` : '<p>No offices are currently listed as available. Ask about future availability.</p>'}</div></section>
<section id="floor-plan"><h2>Find your space</h2><p>Select a room to see its current size, monthly rent and status. Green means available; grey means occupied; amber means reserved or unconfirmed.</p><div id="hub-floor-plan">${floorPlan(units)}</div><div class="hub-details">${rooms.map(([n]) => { const u=units.find(x=>x.label==='Hub '+n);return `<details id="office-${n}"><summary>${n<10?'Office '+n:n===10?'Storage 10':'Warehouse 11'} · ${state(u)}</summary><p>${u?`${size(u)} · ${esc(money(u.marketRent))}`:'Live details unavailable.'}</p>${u?.status==='available'?`<a href="#request" data-request-unit="${esc(u.id)}">Request a viewing</a>`:''}</details>`; }).join('')}</div></section>
<section><h2>Simple space. Shared essentials.</h2><div class="steps"><div class="step"><div class="n">1</div><b>Your own locked office</b><p>A private space for your professional services business.</p></div><div class="step"><div class="n">2</div><b>Shared kitchen &amp; bathroom</b><p>Every tenant has access to the shared amenities.</p></div><div class="step"><div class="n">3</div><b>Talk to the leasing office</b><p>Request a viewing. We confirm current availability and lease details.</p></div></div></section>
<section id="request"><h2>Request a viewing</h2>${notice}<div class="split"><div class="formwrap"><form method="post" action="/hub/inquiry" class="form"><input type="hidden" name="csrf" value="${esc(csrf)}"><label for="name">Full name</label><input id="name" name="name" value="${input('name')}" maxlength="120" required>${err('name')}<div class="row"><div><label for="phone">Phone</label><input id="phone" name="phone" type="tel" maxlength="40" value="${input('phone')}" required>${err('phone')}</div><div><label for="email">Email</label><input id="email" name="email" type="email" maxlength="254" value="${input('email')}" required>${err('email')}</div></div><label for="unit">Office of interest</label><select id="unit" name="unit"><option value="">General office enquiry</option>${available.map(u=>`<option value="${esc(u.id)}"${values.unit===u.id?' selected':''}>${esc(u.label)} · ${size(u)} · ${esc(money(u.marketRent))}</option>`).join('')}</select>${err('unit')}<label for="notes">Your question <span class="opt">(optional)</span></label><textarea id="notes" name="notes" rows="3" maxlength="1000">${input('notes')}</textarea><input name="website" type="text" class="hub-honeypot" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn" type="submit">Send request</button><p class="fine">No payment, hold or confirmed reservation. The leasing office will reply to your request.</p></form></div><aside><h3>Contact The Hub</h3>${contacts()}<p>${esc(C.address)}</p><p>Already renting? <a href="/portal">Log in to the tenant portal</a>.</p></aside></div></section></main><script src="/assets/hub.js"></script>`);
}
module.exports = { home, page, floorPlan, money, state, contacts };
