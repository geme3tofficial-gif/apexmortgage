ALTER TYPE "ledger_transaction_type"
ADD VALUE 'internal_transfer';

CREATE TYPE "money_movement_type" AS ENUM (
    'WALLET_TRANSFER',
    'COUNTER_DEPOSIT',
    'COUNTER_WITHDRAWAL'
);

CREATE TYPE "money_movement_status" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

CREATE TABLE "branch_staff" (
    "user_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "branch_cash_account_id" UUID NOT NULL,
    "invited_by_user_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_staff_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "branch_staff_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "branch_staff_branch_cash_account_id_fkey"
        FOREIGN KEY ("branch_cash_account_id") REFERENCES "branch_cash_accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "branch_staff_email_key" ON "branch_staff"("email");
CREATE INDEX "branch_staff_branch_cash_account_id_is_active_idx"
    ON "branch_staff"("branch_cash_account_id", "is_active");

CREATE TABLE "money_movement_requests" (
    "id" UUID NOT NULL,
    "type" "money_movement_type" NOT NULL,
    "status" "money_movement_status" NOT NULL DEFAULT 'PENDING',
    "account_id" UUID NOT NULL,
    "destination_account_id" UUID,
    "branch_cash_account_id" UUID,
    "requested_by_user_id" UUID,
    "branch_staff_user_id" UUID,
    "reviewed_by_user_id" UUID,
    "ledger_transaction_id" UUID,
    "amount" DECIMAL(19,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "review_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),

    CONSTRAINT "money_movement_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "money_movement_requests_account_id_fkey"
        FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_destination_account_id_fkey"
        FOREIGN KEY ("destination_account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_branch_cash_account_id_fkey"
        FOREIGN KEY ("branch_cash_account_id") REFERENCES "branch_cash_accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_requested_by_user_id_fkey"
        FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_branch_staff_user_id_fkey"
        FOREIGN KEY ("branch_staff_user_id") REFERENCES "branch_staff"("user_id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_reviewed_by_user_id_fkey"
        FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "money_movement_requests_ledger_transaction_id_fkey"
        FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "money_movement_requests_ledger_transaction_id_key"
    ON "money_movement_requests"("ledger_transaction_id");
CREATE INDEX "money_movement_requests_status_created_at_idx"
    ON "money_movement_requests"("status", "created_at");
CREATE INDEX "money_movement_requests_account_id_created_at_idx"
    ON "money_movement_requests"("account_id", "created_at");
CREATE INDEX "money_movement_requests_branch_staff_user_id_created_at_idx"
    ON "money_movement_requests"("branch_staff_user_id", "created_at");

ALTER TABLE "recipients"
    ALTER COLUMN "country" DROP NOT NULL,
    ALTER COLUMN "routing_number_last_four" DROP NOT NULL,
    ADD COLUMN "internal_account_id" UUID;

ALTER TABLE "recipients"
    ADD CONSTRAINT "recipients_internal_account_id_fkey"
        FOREIGN KEY ("internal_account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "recipients_user_id_internal_account_id_key"
    ON "recipients"("user_id", "internal_account_id");
