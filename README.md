# Lotrunner

Vehicle-auction concierge application built with Next.js, Prisma/Postgres, Resend, Stripe, PayPal, and Flutterwave. Customers submit a request, receive a verified quote, approve it, pay a deposit, and follow a private status dashboard.

## Local setup

Requirements: Node.js 20.9+, npm, and PostgreSQL.

```bash
npm ci
cp .env.example .env
npm run db:migrate
npm run dev
```

Generate independent secrets with `openssl rand -base64 48`. Do not reuse a secret between `ADMIN_TOKEN`, `ADMIN_SESSION_SECRET`, and `DASHBOARD_TOKEN_SECRET`.

## Verification

```bash
npm run check
npm audit --omit=dev --audit-level=high
```

CI provisions PostgreSQL, applies the migrations, and runs lint, type-check, unit and payment-integration tests, the production build, and a dependency audit for every push and pull request.

## Database and security model

- Money is stored as integer minor units; database floating-point values are not used for prices.
- Customer dashboards use a 256-bit bearer token. Its hash authorizes access; an AES-GCM-encrypted copy lets transactional emails include the private link.
- The admin secret is exchanged for an eight-hour `HttpOnly`, `Secure`, `SameSite=Strict` signed session cookie.
- Rate-limit buckets are stored in Postgres so limits work across serverless instances.
- Payment attempts are recorded before redirecting. Completion verifies provider reference, amount, currency, and processor transaction before advancing status.
- Payment completion is idempotent; duplicate webhook delivery does not repeat a status transition.

For a fresh database, `npm run db:migrate` applies the baseline and security migrations. If the existing database was previously created with `prisma db push`, baseline it once before deployment:

```bash
npx prisma migrate resolve --applied 202608120000_baseline
npm run db:migrate
```

Back up production first. Legacy dashboard links are intentionally invalidated because they lacked a separate access token. The next admin update to a legacy request creates its private token; any status email sent after that contains the new link.

The security migration intentionally retains the old floating-point money columns for a safe rolling deployment. The application no longer reads or writes them. Remove those columns only in a later cleanup migration after this release has been verified in production.

The security migration also adds `vehicleOptions` and `selectedOptionId` with `IF NOT EXISTS`. This supports the existing Supabase database, which predates those Prisma fields, while remaining safe for fresh databases where the baseline already created them. All application tables have RLS enabled with no Data API policies because customers and staff access them only through the server-side application routes.

## Payment configuration

Keep PayPal/Flutterwave in sandbox and Stripe in test mode until all flows have been exercised end-to-end with webhooks.

- Stripe webhook: `POST /api/webhooks/stripe`, event `checkout.session.completed`.
- Flutterwave webhook: `POST /api/webhooks/flutterwave`; configure the same hash as `FLW_WEBHOOK_SECRET_HASH`.
- PayPal captures through `/api/paypal/capture` with order, amount, currency, and request verification.
- Wire transfer is hidden unless complete bank information is configured. Admin must confirm receipt before moving to `DEPOSIT_RECEIVED`.

## Production checklist

1. Run `npm run db:migrate`.
2. Set every required environment variable and redeploy.
3. Disable Vercel deployment protection for the public production domain while keeping previews protected.
4. Complete sandbox payment/webhook tests before adding live credentials.
5. Add and verify the production domain in Resend.
6. Have a licensed attorney review Terms and Privacy, then set `LEGAL_REVIEWED=true`.
7. Verify auction licensing, title-transfer, refund, consumer-protection, and cross-border obligations for every jurisdiction served.

## Routes

- `/` — landing page
- `/quote` — fee calculator
- `/request` — public request form
- `/dashboard/[id]?token=...` — private customer tracker
- `/admin` — staff session login and operations dashboard
