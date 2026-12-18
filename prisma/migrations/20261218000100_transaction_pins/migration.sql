ALTER TABLE "user_security"
  ADD COLUMN "transaction_pin_hash" VARCHAR(255);

ALTER TYPE "money_movement_status" ADD VALUE IF NOT EXISTS 'SUSPENDED';
ALTER TYPE "external_transfer_status" ADD VALUE IF NOT EXISTS 'SUSPENDED';
