ALTER TABLE "user_security"
  ADD COLUMN "transaction_pin_failed_attempts" INTEGER NOT NULL DEFAULT 0;
