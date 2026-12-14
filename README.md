This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Database setup

The database uses Prisma ORM with Supabase PostgreSQL. Copy `.env.example` to `.env.local`, then set:

- `DATABASE_URL` to the Supabase transaction-pooler URL for application connections.
- `DIRECT_URL` to the direct database URL for Prisma migrations. If Supabase does not support direct connections from your environment, use its session pooler URL instead.
- `SHADOW_DATABASE_URL` optionally to a dedicated non-production Supabase project if the development database cannot create Prisma's shadow database. Never point it at production.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project API settings.
- `SITE_URL` to the canonical app origin when it cannot be detected automatically; Vercel deployment URLs are used as a fallback.

Keep `.env` and all database credentials private. The checked-in example contains placeholders only.

Supabase email confirmation links return through `/auth/callback`. Add the production callback URL (for example, `https://your-domain.example/auth/callback`) to Supabase Authentication URL Configuration's redirect allow list. Set Supabase's Site URL to the production origin as a fallback.

After configuring a development database and, if needed, a dedicated shadow project, run:

```bash
npm run db:generate
npm run db:migrate:dev -- --name init
```

For production, back up the database and apply committed migrations with `npm run db:migrate:deploy`. Do not run development migrations against production.

### Synthetic demo data

Run `npm run db:seed` against a development database to upsert 23 synthetic users and accounts shaped like the supplied export. These records use fictional names, reserved example phone numbers, synthetic account numbers and IDs, and do not create Supabase Auth users. The seed contains no email addresses, passwords, PINs, security questions/answers, or real image/document paths. Re-running it resets the same demo records to their sample values; it does not delete other records. Do not run it against production.

### Admin dashboard

Open `/admin/login` and sign in with a Supabase Auth account that has an entry in `public.admin_roles`. To grant the first administrator, create the Auth user in the Supabase dashboard, copy that user's Auth UUID, and run this statement in the Supabase SQL editor after migrations are applied:

```sql
INSERT INTO public.admin_roles (user_id)
VALUES ('<SUPABASE_AUTH_USER_UUID>'::uuid)
ON CONFLICT (user_id) DO NOTHING;
```

Admin sign-in, dashboard reads, account reviews, and sign-out use dedicated handlers under `/api/admin/`. Prisma database reads and writes for these operations live in those `route.ts` handlers; UI components do not access the database. Each protected handler verifies the Supabase session and the `admin_roles` row. Account status and verification changes require a reason and are written to `admin_audit_logs`. The admin tables have RLS enabled and no client-access policies. The overview omits balances; the authorized user-details and demo-ledger pages display balances for account management. Enable MFA for administrator accounts before production use.

The admin navigation includes an account overview, a searchable user directory with reason-required profile edits, demo ledger adjustments, and sign-in security monitoring. Security activity supports reasoned sign-in blocks/unblocks, global session revocation, and selected event deletion; deletion actions are recorded as protected security events. The activity page links to existing account and transfer suspension controls. Admin financial adjustments are limited to accounts marked as synthetic demo data and are disabled when `NODE_ENV=production`.

Profile pictures are optional during registration and can be changed or removed in customer Settings. They are stored in a private `profile-images` Supabase Storage bucket, which is created on first upload if missing. The server requires `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`); images are limited to JPEG, PNG, or WebP files up to 4 MB and are served with short-lived signed URLs.

Configure `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` in `.env.local` to send notices for admin demo balance credits and debits. The email includes the amount, previous and new balances, masked account suffix, and the admin-entered reason. The balance update, ledger entry, audit record, and notification outbox row are committed together; delivery failures are visible in the user-management modal and can be retried without repeating the balance change. Adjustments are blocked if the affected Supabase Auth user has no email address or Resend is not configured. Synthetic seed profiles intentionally have no Auth email, so they cannot receive these adjustment notices.

Customer sign-in records valid IP metadata and security events. Vercel's trusted country header is enabled automatically when `VERCEL=1` and `TRUSTED_GEO_HEADER_PROVIDER` is unset. On other hosting providers, set `TRUSTED_GEO_HEADER_PROVIDER` to `cloudflare` or `vercel` only when requests reach the app through that provider's trusted edge; set it to `none` to disable country monitoring. Without a trusted provider, country-based freezes are inactive and forwarded IPs are explicitly labeled unverified. When trusted country monitoring is active, a country change freezes the user's non-closed accounts and locks sign-in for manual review. Security events older than 30 days are pruned on sign-in attempts and when administrators read the security activity page; configure a scheduled database cleanup if strict unattended deletion is required.

Customer funding and transfers are simulated ledger operations only. The API rejects them in production and verifies that every involved account is both marked demo and eligible for transfers. They do not connect to payment networks or move real money. The dashboard masks account numbers and offers these test actions only for eligible synthetic accounts.

### Schema and existing data

The initial schema separates user profiles from accounts. `users.id` is the UUID from Supabase Auth; login credentials and email remain in Supabase Auth rather than this public profile table. PINs and security-question answers are intentionally not stored. Account balances use decimal columns, account numbers remain strings, and image/document fields store private Supabase Storage object paths rather than file contents. Row-level security is enabled with owner-scoped profile and account access. Prisma server connections may bypass RLS, so server-side code must still authorize every operation.

The supplied JSON is a record export, not a database schema. Its rows are not included in migrations, seeds, or this repository. Before migrating any real records:

1. Work from a protected, encrypted export in a controlled environment; do not commit or share the records.
2. Validate and reconcile rows locally, including duplicate emails/account numbers, dates, currency codes, and decimal amounts. Map each profile to its corresponding Supabase Auth UUID.
3. Use a password-reset flow rather than moving legacy credentials. Do not migrate PINs or security-question answers. Treat any previously shared credential data as exposed and rotate it.
4. Upload images and verification documents to private Storage buckets and migrate only their object paths.
5. Test the import and restore procedure on a separate development project, reconcile record counts and balances, and review RLS and server-side authorization before production.

The exported balances are snapshots, not a transaction ledger. Synthetic seed balances are represented as opening entries in the demo ledger. Do not use these test financial features for real accounts or production financial activity.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
