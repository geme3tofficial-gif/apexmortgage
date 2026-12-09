CREATE TYPE "admin_adjustment_email_status" AS ENUM (
    'pending',
    'sending',
    'sent',
    'failed'
);

CREATE TABLE "admin_adjustment_notifications" (
    "id" UUID NOT NULL,
    "ledger_transaction_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "recipient_email" VARCHAR(254) NOT NULL,
    "recipient_first_name" VARCHAR(100) NOT NULL,
    "account_number_last_four" CHAR(4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "direction" "ledger_entry_direction" NOT NULL,
    "amount" DECIMAL(19, 2) NOT NULL,
    "previous_balance" DECIMAL(19, 2) NOT NULL,
    "new_balance" DECIMAL(19, 2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "admin_adjustment_email_status" NOT NULL DEFAULT 'pending',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "failure_message" VARCHAR(500),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admin_adjustment_notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "admin_adjustment_notifications_ledger_transaction_id_key"
        UNIQUE ("ledger_transaction_id"),
    CONSTRAINT "admin_adjustment_notifications_ledger_transaction_id_fkey"
        FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "admin_adjustment_notifications_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "admin_adjustment_notifications_account_id_fkey"
        FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "admin_adjustment_notifications_amount_check"
        CHECK ("amount" > 0),
    CONSTRAINT "admin_adjustment_notifications_attempt_count_check"
        CHECK ("attempt_count" >= 0)
);

CREATE INDEX "admin_adjustment_notifications_status_created_at_idx"
ON "admin_adjustment_notifications"("status", "created_at");

CREATE INDEX "admin_adjustment_notifications_user_id_created_at_idx"
ON "admin_adjustment_notifications"("user_id", "created_at");

ALTER TABLE public.admin_adjustment_notifications ENABLE ROW LEVEL SECURITY;
