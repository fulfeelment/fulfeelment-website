# Cloudflare hosting and contact form

This change preserves the static website and adds an optional same-origin contact endpoint. GitHub Pages remains usable with the existing email-draft and copy alternatives. Cloudflare deployment and domain cutover are separate owner decisions; this repository does not contain account-specific configuration or credentials.

## Contact flow

- Visitors submit the existing form. The Worker validates field types, lengths, topic allowlist, request origin, hostname and media type; requires server verification of a Cloudflare Turnstile token; and rate-limits requests by connecting IP. It maps the consulting, coaching and general routes to the site's existing published email addresses. Email content is plain text and the visitor's address is used only as Reply-To. The website cannot be used to choose arbitrary recipients, sender addresses, subjects or headers.
- Resend provides a receipt for accepted email submissions, not proof of final inbox delivery. The confirmation appears only after acceptance. Errors preserve the fields and provide the traditional email/copy option. Identical retries on the same page reuse an idempotency key within 24 hours; refreshing the page, changing the payload or retrying after 24 hours can result in a new email. There is no automatic retry or local submission database.
- The build copies only root-level static site assets to `dist/`; source, test code, package files and secrets are excluded. The existing GitHub Pages release versioning remains. Do not place secrets or private content in the public repository or root assets.

## Verify locally

Node 24; from a clean clone:

```sh
npm ci
npm run build
npm test
npx playwright install --with-deps chromium --only-shell
npm run test:browser
npm run deploy:check
```

The browser test uses synthetic Turnstile and email responses. The dry-run validates the deployment bundle locally; it does not publish. The added continuous integration workflow performs these checks without deployment or write permissions. Actual mail delivery and hosted Turnstile behavior require owner-approved testing.

## Configure the hosting account (owner)

1. Create or select a Cloudflare Workers project. Begin with a separate staging Worker and an exact staging hostname; do not add the production custom domain yet. Use the free plan unless separately approved. Assign a unique rate-limiter namespace ID per Worker in its configuration. The default in `wrangler.jsonc` is a suggested namespace, not an account ID.
2. Create a managed Turnstile widget restricted to the exact hostnames for each environment. Create a Resend sending-only subdomain (separate from the receiving email domain) using the exact domain-verification records provided by Resend. Use a sending-only API key scoped to this verified domain, rather than account-wide permissions. Disable open/click tracking. [Turnstile setup](https://developers.cloudflare.com/turnstile/get-started/) · [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction) · [Resend key permissions](https://resend.com/docs/dashboard/api-keys/permissions).
3. Deploy the static site/Worker initially without secrets, using the account owner's `wrangler login` and the reviewed configuration for the intended Worker. The contact endpoint is disabled until configured. Enter these five values through Cloudflare's dashboard or the interactive `wrangler secret put NAME` command, with the appropriate config for the intended environment. Do not echo credentials, commit a filled config file, or transfer keys through chat.

| Configuration name | Value supplied by owner |
|---|---|
| `CONTACT_HOSTNAMES` | Comma-separated exact permitted website hostnames. |
| `CONTACT_FROM` | Verified sender address (optionally with display name). |
| `TURNSTILE_SITE_KEY` | Public site key for managed widget. |
| `TURNSTILE_SECRET_KEY` | Private verification key. |
| `RESEND_API_KEY` | Sending-only key scoped to sender domain. |

No test credentials or alternate recipients are in the production Worker. The production route allowlist is fixed to the three existing website addresses. For staging, test only with synthetic data and the recipients' consent, or use a separately reviewed staging-only change that is never merged. Use separate widget and sending credentials for staging and production. Configure the hostnames in both the Worker and Turnstile widget.

4. Send one explicitly approved test inquiry to each existing inbox and verify actual receipt and Reply-To, provider status, success/error display, mobile layout and keyboard accessibility. Verify real hosted challenge accessibility, failure behavior and latency. Ensure the privacy notice identifies Cloudflare and Resend as processors, describes form fields and purpose, mailbox retention and contact/rights. Resend's standard plans retain mail data and delivery logs for 30 days in the US. Leave confidential details out of the form; do not enable Resend Inboxes AI for this purpose. [Cloudflare Turnstile privacy](https://developers.cloudflare.com/turnstile/reference/turnstile-privacy-addendum/) · [Resend data processing](https://resend.com/security/gdpr/).

## Production cutover and rollback

After staging verification, deploy the reviewed main revision using production secrets, then add the intended production [Worker custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Before moving nameservers or changing DNS, export and compare the entire existing DNS zone. Preserve existing MX, SPF, DKIM, DMARC, autodiscover, all unrelated subdomains, registration and email hosting. Resend's separate sending domain does not replace current receiving mailboxes. Verify secure HTTPS, navigation anchors, static assets and contact delivery on the real domain. Keep GitHub Pages and prior web DNS values as rollback; revert the Worker code to the previous verified version or restore previous web DNS if necessary. Never cancel an existing hosting service until dependencies on its DNS, mail, registration and other services are verified.

## Cost and operational limits

Current documented free allowances: [Workers](https://developers.cloudflare.com/workers/platform/pricing/) 100,000 dynamic requests/day, 10 ms CPU per invocation; [static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) free without Worker invocation; [Turnstile](https://developers.cloudflare.com/turnstile/plans/) unlimited free challenges; [Resend](https://resend.com/pricing) 3,000 emails/month, 100/day. No paid service is necessary for ordinary small-volume usage within these allowances. Cloudflare's rate limiter is approximate per location, not a global quota. Monitor quota, provider bounce notices, and owner-approved synthetic checks; the contact endpoint returns readable failure on service limits rather than claiming submission. Existing domain renewal and email mailbox service are separate. Reassess durable receipt storage, queueing or higher quotas only if the owner needs them, with an explicit retention policy.
