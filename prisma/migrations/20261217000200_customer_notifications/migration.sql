CREATE TYPE "customer_notification_type" AS ENUM (
    'account_balance_update'
);

CREATE TABLE "customer_notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "ledger_transaction_id" UUID NOT NULL,
    "type" "customer_notification_type" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "message" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_notifications_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customer_notifications_account_id_fkey"
        FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customer_notifications_ledger_transaction_id_fkey"
        FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "customer_notifications_user_id_read_at_created_at_idx"
ON "customer_notifications"("user_id", "read_at", "created_at");

CREATE INDEX "customer_notifications_ledger_transaction_id_idx"
ON "customer_notifications"("ledger_transaction_id");

ALTER TABLE public.customer_notifications ENABLE ROW LEVEL SECURITY;
