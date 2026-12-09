-- Extend admin audit actions.
ALTER TYPE "admin_audit_action" ADD VALUE 'USER_PROFILE_UPDATED';
ALTER TYPE "admin_audit_action" ADD VALUE 'USER_SECURITY_UNLOCKED';
ALTER TYPE "admin_audit_action" ADD VALUE 'DEMO_LEDGER_ADJUSTMENT';

-- Create security event types.
CREATE TYPE "security_event_type" AS ENUM (
    'login_succeeded',
    'login_failed',
    'login_locked',
    'country_change_frozen',
    'admin_unlocked'
);

-- Create ledger types.
CREATE TYPE "ledger_transaction_type" AS ENUM (
    'demo_opening_balance',
    'demo_funding',
    'demo_transfer',
    'admin_adjustment'
);

CREATE TYPE "ledger_entry_direction" AS ENUM ('CREDIT', 'DEBIT');

-- Mark only the known synthetic seed accounts as demo records.
ALTER TABLE "accounts"
ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false;

UPDATE "accounts"
SET "is_demo" = true
WHERE "account_number" LIKE '999900000000%';

-- Add auditable user-profile scope to admin logs.
ALTER TABLE "admin_audit_logs"
ALTER COLUMN "account_id" DROP NOT NULL;

ALTER TABLE "admin_audit_logs"
ADD COLUMN "user_id" UUID,
ADD COLUMN "changed_fields" VARCHAR(255);

ALTER TABLE "admin_audit_logs"
ADD CONSTRAINT "admin_audit_logs_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_audit_logs"
ADD CONSTRAINT "admin_audit_logs_subject_check"
CHECK ("account_id" IS NOT NULL OR "user_id" IS NOT NULL);

CREATE INDEX "admin_audit_logs_user_id_created_at_idx"
ON "admin_audit_logs"("user_id", "created_at");

-- Store login lock state separately from profile and account data.
CREATE TABLE "user_security" (
    "user_id" UUID NOT NULL,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(6),
    "lock_reason" VARCHAR(255),
    "last_country_code" CHAR(2),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_security_pkey" PRIMARY KEY ("user_id")
);

-- IP addresses and country codes are retained as security activity metadata.
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "actor_user_id" UUID,
    "event_type" "security_event_type" NOT NULL,
    "ip_address" VARCHAR(45),
    "country_code" CHAR(2),
    "summary" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "security_events_user_id_created_at_idx"
ON "security_events"("user_id", "created_at");

CREATE INDEX "security_events_event_type_created_at_idx"
ON "security_events"("event_type", "created_at");

-- Store immutable transaction groups and account-level ledger entries.
CREATE TABLE "ledger_transactions" (
    "id" UUID NOT NULL,
    "type" "ledger_transaction_type" NOT NULL,
    "initiated_by_user_id" UUID,
    "admin_actor_user_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "direction" "ledger_entry_direction" NOT NULL,
    "amount" DECIMAL(19, 2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ledger_entries_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "ledger_entries_transaction_id_fkey"
        FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ledger_entries_account_id_fkey"
        FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ledger_transactions_initiated_by_user_id_created_at_idx"
ON "ledger_transactions"("initiated_by_user_id", "created_at");

CREATE INDEX "ledger_transactions_admin_actor_user_id_created_at_idx"
ON "ledger_transactions"("admin_actor_user_id", "created_at");

CREATE INDEX "ledger_transactions_created_at_idx"
ON "ledger_transactions"("created_at");

CREATE INDEX "ledger_entries_account_id_created_at_idx"
ON "ledger_entries"("account_id", "created_at");

CREATE INDEX "ledger_entries_transaction_id_idx"
ON "ledger_entries"("transaction_id");

-- Existing demo account balances are represented as opening ledger credits.
WITH demo_accounts AS (
    SELECT "id", "balance", "created_at"
    FROM "accounts"
    WHERE "is_demo" = true AND "balance" > 0
),
opening_transactions AS (
    INSERT INTO "ledger_transactions" (
        "id", "type", "reason", "created_at"
    )
    SELECT
        md5('demo-opening-transaction:' || "id"::text)::uuid,
        'demo_opening_balance',
        'Synthetic demo opening balance',
        "created_at"
    FROM demo_accounts
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
)
INSERT INTO "ledger_entries" (
    "id", "transaction_id", "account_id", "direction", "amount", "created_at"
)
SELECT
    md5('demo-opening-entry:' || "id"::text)::uuid,
    md5('demo-opening-transaction:' || "id"::text)::uuid,
    "id",
    'CREDIT',
    "balance",
    "created_at"
FROM demo_accounts
ON CONFLICT ("id") DO NOTHING;

-- These tables are accessed by server-side API route handlers only.
ALTER TABLE public.user_security ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
