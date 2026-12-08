This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Database setup

The database uses Prisma ORM with Supabase PostgreSQL. Create a Supabase project, copy `.env.example` to `.env`, and set:

- `DATABASE_URL` to the Supabase transaction-pooler URL for application connections.
- `DIRECT_URL` to the direct database URL for Prisma migrations. If Supabase does not support direct connections from your environment, use its session pooler URL instead.
- `SHADOW_DATABASE_URL` optionally to a dedicated non-production Supabase project if the development database cannot create Prisma's shadow database. Never point it at production.

Keep `.env` and all database credentials private. The checked-in example contains placeholders only.

This sets up the Prisma schema and migration workflow; application-side Prisma connections can be wired once the Supabase project is ready. After setting up a development database and, if needed, a dedicated shadow project, run:

```bash
npm run db:generate
npm run db:migrate:dev -- --name init
```

For production, back up the database and apply committed migrations with `npm run db:migrate:deploy`. Do not run development migrations against production.

### Schema and existing data

The initial schema separates user profiles from accounts. `users.id` is the UUID from Supabase Auth; login credentials and email remain in Supabase Auth rather than this public profile table. PINs and security-question answers are intentionally not stored. Account balances use decimal columns, account numbers remain strings, and image/document fields store private Supabase Storage object paths rather than file contents. Row-level security is enabled with owner-scoped profile and account access. Prisma server connections may bypass RLS, so server-side code must still authorize every operation.

The supplied JSON is a record export, not a database schema. Its rows are not included in migrations, seeds, or this repository. Before migrating any real records:

1. Work from a protected, encrypted export in a controlled environment; do not commit or share the records.
2. Validate and reconcile rows locally, including duplicate emails/account numbers, dates, currency codes, and decimal amounts. Map each profile to its corresponding Supabase Auth UUID.
3. Use a password-reset flow rather than moving legacy credentials. Do not migrate PINs or security-question answers. Treat any previously shared credential data as exposed and rotate it.
4. Upload images and verification documents to private Storage buckets and migrate only their object paths.
5. Test the import and restore procedure on a separate development project, reconcile record counts and balances, and review RLS and server-side authorization before production.

The exported balances are snapshots, not a transaction ledger. Do not implement transfers or balance-changing operations until an auditable ledger and reconciliation rules are designed.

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
