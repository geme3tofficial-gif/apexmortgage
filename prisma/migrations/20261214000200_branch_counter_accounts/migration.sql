ALTER TYPE "ledger_transaction_type"
ADD VALUE 'counter_deposit';

ALTER TYPE "ledger_transaction_type"
ADD VALUE 'counter_withdrawal';

ALTER TYPE "ledger_transaction_type"
ADD VALUE 'branch_opening_balance';

ALTER TYPE "admin_audit_action"
ADD VALUE 'BRANCH_COUNTER_TRANSACTION';

CREATE TABLE "branch_cash_accounts" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_cash_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "branch_cash_accounts_balance_nonnegative_check" CHECK ("balance" >= 0)
);

CREATE UNIQUE INDEX "branch_cash_accounts_name_key"
ON "branch_cash_accounts"("name");

ALTER TABLE "ledger_entries"
ALTER COLUMN "account_id" DROP NOT NULL;

ALTER TABLE "ledger_entries"
ADD COLUMN "branch_cash_account_id" UUID;

ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_branch_cash_account_id_fkey"
FOREIGN KEY ("branch_cash_account_id") REFERENCES "branch_cash_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_exactly_one_account_check"
CHECK (
    ("account_id" IS NOT NULL AND "branch_cash_account_id" IS NULL)
    OR ("account_id" IS NULL AND "branch_cash_account_id" IS NOT NULL)
);

CREATE INDEX "ledger_entries_branch_cash_account_id_created_at_idx"
ON "ledger_entries"("branch_cash_account_id", "created_at");

ALTER TABLE public.branch_cash_accounts ENABLE ROW LEVEL SECURITY;
