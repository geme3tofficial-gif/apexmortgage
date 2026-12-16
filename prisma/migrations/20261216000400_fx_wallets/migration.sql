ALTER TYPE "ledger_transaction_type" ADD VALUE 'currency_conversion';

CREATE TABLE "currency_wallets" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "currency_wallets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "currency_wallet_entries" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "wallet_id" UUID NOT NULL,
    "direction" "ledger_entry_direction" NOT NULL,
    "amount" DECIMAL(19,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currency_wallet_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "fx_conversions" (
    "id" UUID NOT NULL,
    "ledger_transaction_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "source_currency" CHAR(3) NOT NULL,
    "destination_currency" CHAR(3) NOT NULL,
    "source_amount" DECIMAL(19,2) NOT NULL,
    "destination_amount" DECIMAL(19,2) NOT NULL,
    "market_rate" DECIMAL(24,12) NOT NULL,
    "applied_rate" DECIMAL(24,12) NOT NULL,
    "spread_amount" DECIMAL(19,2) NOT NULL,
    "market_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_conversions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "currency_wallets_user_id_currency_key"
    ON "currency_wallets"("user_id", "currency");
CREATE INDEX "currency_wallets_user_id_created_at_idx"
    ON "currency_wallets"("user_id", "created_at");
CREATE INDEX "currency_wallet_entries_wallet_id_created_at_idx"
    ON "currency_wallet_entries"("wallet_id", "created_at");
CREATE INDEX "currency_wallet_entries_transaction_id_idx"
    ON "currency_wallet_entries"("transaction_id");
CREATE UNIQUE INDEX "fx_conversions_ledger_transaction_id_key"
    ON "fx_conversions"("ledger_transaction_id");
CREATE UNIQUE INDEX "fx_conversions_idempotency_key_key"
    ON "fx_conversions"("idempotency_key");
CREATE INDEX "fx_conversions_user_id_created_at_idx"
    ON "fx_conversions"("user_id", "created_at");

ALTER TABLE "currency_wallets"
    ADD CONSTRAINT "currency_wallets_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "currency_wallet_entries"
    ADD CONSTRAINT "currency_wallet_entries_transaction_id_fkey"
    FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "currency_wallet_entries"
    ADD CONSTRAINT "currency_wallet_entries_wallet_id_fkey"
    FOREIGN KEY ("wallet_id") REFERENCES "currency_wallets"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fx_conversions"
    ADD CONSTRAINT "fx_conversions_ledger_transaction_id_fkey"
    FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fx_conversions"
    ADD CONSTRAINT "fx_conversions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
