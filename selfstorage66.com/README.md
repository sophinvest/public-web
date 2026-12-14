# Shared storage and tenant portal

This Express app serves the existing storage website and the shared tenant portal.
Host profiles in `tenant-portal.js` select SelfStorage66 or Sophinvest branding;
they never select a person's records. Unknown hosts return 421. The general host
serves only portal/static/health/version routes; storage booking, signup, webhook
and payment controls retain their existing behavior on storage hosts.

## Authentication and data

`POST https://admin.sophinvest.com/api/tenant-portal` is the sole source for the
new login, password consumption, session validity and lease/ledger projection.
The fixed server-to-server client uses the existing `STORAGE_SIGNUP_SECRET` and
`x-storage-signup-secret`; it never uses `ADMIN_SECRET`. `SESSION_SECRET` signs
host-bound wrappers around opaque admin sessions and CSRF tokens. Cookie lifetime
is at most eight hours, Secure, HttpOnly, SameSite=Strict and host-only. Writes
require the same trusted Origin and a matching signed CSRF token. Browser UUIDs
never select accounts or leases. Errors and upstream bodies are not logged.

`/set-password?token=…` captures the link token in page memory, removes its query
from history, and submits to the same origin. No storage API persists link tokens
or passwords. A successful change clears the portal session and goes to login.
Invalid/used/expired links share one message. Transport failures remain visibly
different from an empty account or zero balance.

Legacy `DATA_DIR/tenants.json` credentials and `ss66` cookies continue on storage
hosts only. Admin login is attempted first; a valid admin session always gets
live admin data and never falls back to JSON balances. No tenants are imported,
deleted or migrated. Existing signup continues to issue its legacy login until a
separately verified migration handles compatibility. Startup logs record counts
only (including whether the source file exists), never identities or hashes.
The shared-secret-only `/portal/legacy-inventory` diagnostic returns counts only.

Payments stay on the existing JSON-backed storage route. Admin-backed dashboards
are read-only and do not add a second payment integration. Online signup/payment
feature switches remain unchanged.

## Deployment and checks

Deploy both `selfstorage66.com` and `tenant.sophinvest.com` on the same existing
Coolify app `lyx7gr2zruplyeg0lleewf1t`, preserving all configured domains and
storage mounts. Docker uses the lockfile and bakes `SOURCE_COMMIT`, a numeric
build number and release description into `release.json`; `/api/version` and
page footers expose that artifact identity. No database or schema lives here.
Use the registered public target in `paperclip-deploy-verify` v2.41.0 or later:
`--repo sophinvest/public-web --app-url https://selfstorage66.com`.

Run `npm ci`, `npm test`, `npm audit --audit-level=high` and Node syntax checks.
The project has no TypeScript or lint script. Security/HTTP tests use local
provider fixtures; storage signup tests terminate at a mocked admin boundary.
Never emit fabricated records or send real tenant mail for validation.
All ledger tables use the shared fixed-width/wrapping styles (SOP-13037), with
horizontal scrolling at 390px and full text retained.

## Password links and bridge diagnostics (SOP-13065)

`assets/tenant-token.js` owns the public token contract for both browser and POST:
exactly 43 base64url characters, a dot and the 64 lowercase hex email digest
issued by admin. Admin alone enforces token expiry, email binding and single use.
The validator script loads before the password script on both host skins.

`GET /portal/bridge-diagnostics` requires the existing bridge header. It calls
the actual fixed admin destination with an unsupported action: a JSON HTTP 400
proves the request passed authentication without reading or changing any record.
Only status and allowlisted network failure codes are returned. Public login
errors remain generic. The admin-secret-only `/api/admin/diagnostics/tenant-portal`
route invokes this and `/portal/legacy-inventory` server-side, keeping the shared
secret off agent runtimes. Legacy inventory returns explicit `source` state;
missing/unreadable JSON is never silently counted as an empty tenant file.

## The Hub, Winslow (SOP-13066)

Set HUB_PORTAL_ORIGIN to the same clean HTTPS origin on this application and admin.
It is the single named hostname setting; no URL is copied into templates, links or
browser code. Initial temporary origin: https://thehub-winslow.51-81-243-93.sslip.io.
The trusted Hub host serves a Clean Light office landing page; /portal and
/set-password reuse the shared router and host-bound cookies. Storage signup,
payment and legacy accounts remain inaccessible on Hub. Keep HTTPS for __Host cookies.

The fixed admin bridge action hub_availability returns only assigned active leaf
units (local UUID, label, square feet, market rent, status). Root and the live
/hub/availability read use no-store; unavailable data is an explicit error, never
hard-coded rates or a false no-vacancy claim. List and SVG use one response.
Inquiries re-read availability, validate selected unit and existing form fields,
then reuse booking-mail.js to BOOKING_TO (default Jean) without a hold or payment.
Production proof is read-only; test mail through an injected fixture only.
Contacts live once in hub-config.js. Until approved public staff contacts exist,
use the existing inquiry contact pattern; no Edgewood or personal phone numbers.

Imagery (SOP-13120): the hero and responsive four-photo gallery bundle WebP
copies of the real building photos from the Cushman & Wakefield appraisal,
filed as Photos on property f3504fe3-6b9e-43fe-bc52-f9fcf4047a32 in admin.
Source attachments: exterior 6f30bb1d-6636-477b-b03c-6b1591db64e0;
office 03ec5845-deb9-4a11-b473-01f019138f61;
kitchen 78edd9ff-863f-4e9d-b87d-7c12da04c881;
bathroom cf244499-5e74-4ae5-9b8d-ddea49748049;
parking 941cecff-65ca-4981-97c8-622ff66359a7.
The parking copy is cropped to (320,235)-(709,527) to exclude distant vehicles
and licence plates. No people, barbershop interior or Street View imagery is
published. The former downtown stock photo and its credit have been removed.
Each image has alt text and dimensions; gallery images load lazily.
The inline accessible SVG remains a schematic redrawn from the owner's stored
floor plan; original prices, status labels and tenant names are omitted.

## Home portal routing (SOP-13077)

The shared portal uses the admin broker's derived lease destinations. A single destination redirects after
login; mixed holdings show each portal and its units. The destination redeems a 90-second single-use
credential from the URL fragment, erases it before posting, and installs its own host-only cookie. Unknown
hosts and noncanonical handoff destinations fail closed. `/portal?view=account` shows only the current
portal's leases; the chooser remains available from the account page. Email links are selected in admin.
Legacy storage credentials remain in the existing store, work from generic sign-in, and transfer only to
SelfStorage66 through an issued-nonce map. Unknown nonce, restart, another worker, changed password and
wrong host reject the transfer. No credential migration or new per-portal account is performed.

Every portal page uses `Referrer-Policy: origin`: native forms and same-origin fetches retain their true Origin for strict CSRF checks, while referrers contain no path or query (including reset tokens). Token scripts erase link credentials before subsequent requests.
Native form redirects are permitted by Content Security Policy only to the configured canonical portal origins, using the same allowlist as handoff destination validation.

Hub uses the same canonical-destination, chooser, CSRF form-action and one-use handoff implementation. Its trusted destination is derived from HUB_PORTAL_ORIGIN, never a second hostname list.
