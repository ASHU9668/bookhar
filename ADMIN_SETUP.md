# Bookkhar admin dashboard

A protected user directory is served at `/admin/` (for example `https://bookhar.pages.dev/admin/`).

## Setup (required before admin access works)

In Cloudflare Workers & Pages > your Pages project > Settings > Variables and Secrets, add the **server-side** environment variable `ADMIN_EMAILS` containing the comma-separated email addresses allowed to administer the site (example `owner@example.com`). Add to both production and preview as appropriate, then redeploy. Do not put this value in public frontend assets. The email must belong to a verified Bookkhar server account, so log in through the normal app first. Avoid using temporary/personal-sharing addresses for admin access.

The dashboard is intentionally fail-closed: if ADMIN_EMAILS is not configured or a user does not have a valid, same-site Bookkhar session and a matching email, its API returns 403.

## Features

- Total user count, new registrations in the past seven days, currently valid sessions.
- Paginated (25 per page) searchable directory with signup dates, verification, and valid session counts.
- Revoke other users' sessions to sign them out (account and password remain intact).
- Only Cloudflare D1 *server* accounts are listed. Guest/device-local accounts cannot be seen centrally. Journal data is device-local and **not** available to admins.
- Admin authorization runs in the server API on every request. No passwords, password hashes, verification codes, secrets or private journal content are returned.

## Operational notes

The UI is served as public static files, but all user data and mutations require server-side authorization. If you require hiding the admin HTML itself, place the route behind Cloudflare Access as an additional layer. `ADMIN_EMAILS` protects the APIs, not the public HTML shell.

Revocation terminates sessions but does not disable an account permanently; users can log in again with the correct credentials. For stronger enforcement, add database-backed suspended-user status and check it consistently in the normal auth handlers before enabling suspension actions.

The signup table has no IP tracking or analytics fields. The dashboard must not claim to report activity that the backend does not store.
