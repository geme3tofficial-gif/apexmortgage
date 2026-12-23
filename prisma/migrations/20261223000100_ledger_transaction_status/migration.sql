DO $$
BEGIN
  CREATE TYPE "ledger_transaction_status" AS ENUM ('successful', 'pending', 'in_progress', 'failed');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ledger_transactions"
ADD COLUMN IF NOT EXISTS "status" "ledger_transaction_status" NOT NULL DEFAULT 'successful';
