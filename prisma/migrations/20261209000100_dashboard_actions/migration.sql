ALTER TYPE "ledger_transaction_type"
ADD VALUE 'demo_external_transfer';

CREATE TYPE "demo_funding_method" AS ENUM (
    'bank_account',
    'cryptocurrency'
);

CREATE TYPE "recipient_account_type" AS ENUM (
    'checking',
    'savings',
    'current'
);

CREATE TYPE "external_transfer_rail" AS ENUM (
    'ach',
    'wire',
    'swift'
);

CREATE TYPE "external_transfer_status" AS ENUM (
    'simulated'
);

CREATE TYPE "card_type" AS ENUM (
    'credit',
    'debit'
);

CREATE TYPE "card_product_code" AS ENUM (
    'everyday',
    'rewards',
    'travel'
);

CREATE TYPE "card_request_status" AS ENUM (
    'pending',
    'approved',
    'declined'
);

CREATE TYPE "loan_type" AS ENUM (
    'personal',
    'business'
);

CREATE TYPE "loan_application_status" AS ENUM (
    'submitted',
    'in_review',
    'approved',
    'declined'
);

CREATE TYPE "support_ticket_category" AS ENUM (
    'account',
    'transfers',
    'cards',
    'loans',
    'security',
    'other'
);

CREATE TYPE "support_ticket_status" AS ENUM (
    'open',
    'in_progress',
    'resolved'
);

ALTER TABLE "ledger_transactions"
ADD COLUMN "funding_method" "demo_funding_method";

CREATE TABLE "recipients" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_holder_name" VARCHAR(150) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "routing_number_last_four" CHAR(4) NOT NULL,
    "account_number_last_four" CHAR(4) NOT NULL,
    "account_type" "recipient_account_type" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipients_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recipients_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "recipients_user_id_is_active_created_at_idx"
ON "recipients"("user_id", "is_active", "created_at");

CREATE TABLE "external_transfers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "ledger_transaction_id" UUID NOT NULL,
    "rail" "external_transfer_rail" NOT NULL,
    "amount" DECIMAL(19, 2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "status" "external_transfer_status" NOT NULL DEFAULT 'simulated',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_transfers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "external_transfers_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "external_transfers_ledger_transaction_id_key"
        UNIQUE ("ledger_transaction_id"),
    CONSTRAINT "external_transfers_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "external_transfers_account_id_fkey"
        FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "external_transfers_recipient_id_fkey"
        FOREIGN KEY ("recipient_id") REFERENCES "recipients"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "external_transfers_ledger_transaction_id_fkey"
        FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "external_transfers_user_id_created_at_idx"
ON "external_transfers"("user_id", "created_at");

CREATE INDEX "external_transfers_account_id_created_at_idx"
ON "external_transfers"("account_id", "created_at");

CREATE TABLE "card_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "card_type" "card_type" NOT NULL,
    "product_code" "card_product_code" NOT NULL,
    "status" "card_request_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_requests_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "card_requests_user_id_created_at_idx"
ON "card_requests"("user_id", "created_at");

CREATE TABLE "loan_applications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "loan_type" "loan_type" NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "gender" VARCHAR(32) NOT NULL,
    "country_code" VARCHAR(8) NOT NULL,
    "phone_number" VARCHAR(32) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "residential_address" VARCHAR(255) NOT NULL,
    "marital_status" VARCHAR(32) NOT NULL,
    "status" "loan_application_status" NOT NULL DEFAULT 'submitted',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loan_applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "loan_applications_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "loan_applications_user_id_created_at_idx"
ON "loan_applications"("user_id", "created_at");

CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "category" "support_ticket_category" NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "status" "support_ticket_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_tickets_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "support_tickets_user_id_created_at_idx"
ON "support_tickets"("user_id", "created_at");

CREATE INDEX "support_tickets_status_created_at_idx"
ON "support_tickets"("status", "created_at");

ALTER TABLE "recipients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "external_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "card_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "loan_applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;
