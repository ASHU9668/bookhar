# Bookkhar SEO and indexing setup

## What's included
- Static crawlable homepage at `/`, original writing-prompt guide at `/journal-prompts`.
- Original app shell at `/app`; registration link `/app?view=signup`; admin still `/admin/` and links back to the app.
- Descriptive title and meta description, canonical URLs, Open Graph/Twitter social sharing metadata with a 1200×630 PNG, and minimal factual WebApplication structured data.
- `/robots.txt` and `/sitemap.xml` list public URLs, exclude API crawling and keep admin/app out of search results with noindex. Noindex is not an access-control mechanism; existing server checks still apply.
- No changes to D1 schema, authentication APIs, storage keys, passwords or OTP provider. Within the same domain, cookies and device-local storage carry over when moving from / to /app. If changing domains, local storage does not transfer automatically; export backups first.
- No third-party tracking is installed. Existing V2 metrics remain first-party. The homepage explains device-local journal storage and its limitations.

## Preview and deploy
Run `npm test`. Deploy this branch in Cloudflare Pages preview (use a separate D1 database and synthetic account). Verify static homepage, guide, all signup/sign-in buttons, guest access, existing login, password reset, admin back link, reload and offline behavior. Check mobile layout, /robots.txt and /sitemap.xml, and verify page source contains the intended tags. Then merge to main to deploy.
Cloudflare normally serves /app and /journal-prompts from their matching HTML files. Existing root password-recovery links are forwarded to /app?reset=1. Visitors now see a landing page first; their bookshelf opens when they click Open my bookshelf or Log in. Do not change the deployment output directory from dist.

The canonical production address is https://bookkhar.com/. Canonical metadata, sitemap, robots.txt and social URLs use this custom domain. Keep the original https://bookhar.pages.dev/ accessible until users have backed up and transferred device-local journals, and verify the custom-domain URL-prefix property. Do NOT move the private workspace to a different host without informing existing users about local storage.

## Google Search Console (requires owner account)
1. Open https://search.google.com/search-console/ and add a URL-prefix property for https://bookkhar.com/.
2. Choose HTML tag verification and copy its google-site-verification meta tag, or download the exact HTML verification file. Provide that tag/file so it can be added to the repository. Never share passwords or login tokens.
3. Once deployed, click Verify, then open Sitemaps and submit sitemap.xml. Inspect the homepage and guide URLs and request indexing. Indexing is not guaranteed or instantaneous.

## Optional GA4 (requires owner account and privacy choices)
1. Create a Google Analytics 4 web stream at https://analytics.google.com/ for the production URL.
2. Send the G- measurement ID. Do not send credentials. Agree on public-site analytics consent and disclosures before enabling third-party collection.
3. Restrict any implementation to public marketing pages and explicitly permitted signup conversion events; never send journal text, photo data, names, emails, OTP codes, account IDs or admin URLs. Disable unnecessary enhanced measurements and test payloads before going live.
4. For now, the app's existing first-party dashboard reports signups and logged-in activity, not traffic acquisition. No Google tracker has been installed.

## Monitoring
Use Search Console once verified to review impressions, clicks, search queries and index coverage. Add genuinely useful journaling guides over time, avoiding thin keyword-stuffed pages or invented reviews.
