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
