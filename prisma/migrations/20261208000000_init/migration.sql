-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "account_type" AS ENUM ('checking', 'savings', 'current');

-- CreateEnum
CREATE TYPE "account_status" AS ENUM ('active', 'restricted', 'closed');

-- CreateEnum
CREATE TYPE "verification_status" AS ENUM ('pending', 'verified', 'rejected');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "country_code" VARCHAR(8),
    "phone_number" VARCHAR(32),
    "date_of_birth" DATE,
    "gender" VARCHAR(32),
    "country" VARCHAR(100),
    "state" VARCHAR(100),
    "city" VARCHAR(100),
    "address" VARCHAR(255),
    "zip_code" VARCHAR(32),
    "profile_image_path" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_number" VARCHAR(34) NOT NULL,
    "account_type" "account_type" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "spending_limit" DECIMAL(19,2),
    "reward_points" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "home_loan_balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "cash_card_balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "auto_loan_balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "spent" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "percent_usage" DECIMAL(5,2),
    "verification_status" "verification_status" NOT NULL DEFAULT 'pending',
    "status" "account_status" NOT NULL DEFAULT 'active',
    "status_reason" TEXT,
    "transfer_access" BOOLEAN NOT NULL DEFAULT false,
    "verification_document_path" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_account_number_key" ON "accounts"("account_number");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enable RLS so access through Supabase's data APIs is denied unless a matching policy applies.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_select_own
ON public.users
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

CREATE POLICY users_insert_own
ON public.users
FOR INSERT
TO authenticated
WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY users_update_own
ON public.users
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY accounts_select_own
ON public.accounts
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));
