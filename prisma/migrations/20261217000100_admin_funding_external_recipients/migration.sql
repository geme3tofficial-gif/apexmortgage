ALTER TYPE "admin_audit_action"
ADD VALUE 'ADMIN_BALANCE_ADJUSTMENT';

ALTER TYPE "ledger_transaction_type"
ADD VALUE 'external_transfer_pending';

ALTER TYPE "ledger_transaction_type"
ADD VALUE 'external_transfer_refund';

ALTER TYPE "external_transfer_status"
ADD VALUE 'pending';

ALTER TYPE "external_transfer_status"
ADD VALUE 'completed';

ALTER TYPE "external_transfer_status"
ADD VALUE 'failed';

ALTER TABLE "recipients"
    ADD COLUMN "rail" "external_transfer_rail",
    ADD COLUMN "bank_name" VARCHAR(150),
    ADD COLUMN "account_number_encrypted" TEXT,
    ADD COLUMN "routing_number_encrypted" TEXT,
    ADD COLUMN "iban_encrypted" TEXT,
    ADD COLUMN "swift_bic" VARCHAR(11),
    ADD COLUMN "bank_address" VARCHAR(255),
    ADD COLUMN "recipient_address" VARCHAR(255);

ALTER TABLE "external_transfers"
    ADD COLUMN "external_reference" VARCHAR(100);

ALTER TABLE "money_movement_requests"
    ADD COLUMN "recipient_id" UUID,
    ADD COLUMN "rail" "external_transfer_rail";

ALTER TABLE "money_movement_requests"
    ADD CONSTRAINT "money_movement_requests_recipient_id_fkey"
        FOREIGN KEY ("recipient_id") REFERENCES "recipients"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "money_movement_requests_recipient_id_idx"
    ON "money_movement_requests"("recipient_id");
