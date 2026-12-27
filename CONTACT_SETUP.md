# Bookkhar contact page
- Public page: https://bookkhar.com/contact (linked from the homepage and guide; included in sitemap).
- Form fields: name, email, topic, message. Users can alternatively email hello@bookkhar.com directly.
- The Pages Function at /api/contact sends a plaintext Brevo transactional email to the fixed destination hello@bookkhar.com using the existing verified sender and sets Reply-To to the submitted email. No automatic reply or public relay. Provider acceptance is not a guarantee of inbox delivery.
- Reuses existing Cloudflare D1 DB binding, OTP_SECRET (HMAC rate limit keys), BREVO_API_KEY, BREVO_SENDER_EMAIL and optional BREVO_SENDER_NAME. No schema migration or additional secrets required.
- Form limits: 3 submissions per IP and per email per hour, up to 25 attempts globally per fixed 24-hour window, to help protect OTP email quotas. Honeypot plus origin check and input validation; these mitigate, not eliminate, spam. For higher-volume public traffic consider Cloudflare Turnstile and a separate mail quota.
- Does not store contact message contents in D1 or automatically read any journal data. The mail provider and recipient mailbox receive the submitted information. Never ask users to send passwords, OTP or private entries.
- After deployment, submit one test enquiry and verify that it arrives at hello@bookkhar.com (check spam and Brevo transactional logs if necessary). The local automated test mocks the provider and sends no actual email.
