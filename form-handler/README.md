# form-handler

Replaces the WordPress contact-form back end for the static sites in this repo (SOP-12388).

- Each static site's nginx (see `<site>/default.conf.template`) forwards `/wp-json/contact-form-7/*` and `/wp-admin/admin-ajax.php` here and adds `X-Form-Site: <site key>`. The page scripts stay the WordPress ones, so the forms look and behave as before.
- `sites.json`: per-site, non-secret settings copied from WordPress (SMTP host/port/user, forced From address, reCAPTCHA site key).
- `forms/*.json`: the Contact Form 7 forms (fields, mail template, messages) exported from WordPress. Nothing secret in them.
- Secrets are environment variables only (Coolify): `SMTP_PASS_<SITE>` and `RECAPTCHA_SECRET_<SITE>` where `<SITE>` is `VRM`, `SOPHINVEST`, `SMVR`, `BUILDERS`, `LAW`.
- Other settings: `RECAPTCHA_MODE` (`enforce` default; `log-only` for testing only), `TEST_RECIPIENT` (testing only: every mail goes to this one address), `INTRO_REFERRALS_URL`, `INTRO_REFERRALS_MODE` (`live` default or `dryrun`), `SUBMISSIONS_DIR` (default `/data/submissions`, one JSON line per submission, replaces Flamingo).
- `npm test` runs the unit tests for validation, templates and the mail headers.

Static-site containers need `FORM_HANDLER_URL` (e.g. `https://forms.example.com`) and `FORM_SITE_KEY` (`vrm`, `sophinvest`, `smvr`, `builders`, `law`).
