ALTER TYPE "admin_audit_action"
ADD VALUE 'BRANCH_MANAGEMENT';

ALTER TABLE "branch_cash_accounts"
ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "admin_audit_logs"
ADD COLUMN "branch_cash_account_id" UUID;

ALTER TABLE "admin_audit_logs"
ADD CONSTRAINT "admin_audit_logs_branch_cash_account_id_fkey"
FOREIGN KEY ("branch_cash_account_id") REFERENCES "branch_cash_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_audit_logs"
DROP CONSTRAINT "admin_audit_logs_subject_check";

ALTER TABLE "admin_audit_logs"
ADD CONSTRAINT "admin_audit_logs_subject_check"
CHECK (
    "account_id" IS NOT NULL
    OR "user_id" IS NOT NULL
    OR "branch_cash_account_id" IS NOT NULL
);

CREATE INDEX "admin_audit_logs_branch_cash_account_id_created_at_idx"
ON "admin_audit_logs"("branch_cash_account_id", "created_at");
