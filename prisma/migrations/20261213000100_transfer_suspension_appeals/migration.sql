ALTER TYPE "admin_audit_action" ADD VALUE 'TRANSFER_SUSPENSION_CHANGED';
ALTER TYPE "admin_audit_action" ADD VALUE 'SUSPENSION_APPEAL_STATUS_CHANGED';

ALTER TABLE "accounts"
ADD COLUMN "transfer_suspended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "transfer_suspension_reason" VARCHAR(500);

ALTER TABLE "user_security"
ADD COLUMN "security_question_1" VARCHAR(160),
ADD COLUMN "security_answer_hash_1" VARCHAR(161),
ADD COLUMN "security_question_2" VARCHAR(160),
ADD COLUMN "security_answer_hash_2" VARCHAR(161),
ADD COLUMN "appeal_verification_failed_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "appeal_verification_locked_until" TIMESTAMPTZ(6),
ADD CONSTRAINT "user_security_security_questions_check"
CHECK (
  ("security_question_1" IS NULL) = ("security_answer_hash_1" IS NULL)
  AND ("security_question_2" IS NULL) = ("security_answer_hash_2" IS NULL)
  AND (("security_question_1" IS NULL) = ("security_question_2" IS NULL))
);

CREATE TABLE "suspension_appeals" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "reason" VARCHAR(4000) NOT NULL,
  "security_questions_passed" BOOLEAN NOT NULL DEFAULT false,
  "status" "support_ticket_status" NOT NULL DEFAULT 'open',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "suspension_appeals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "suspension_appeals_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "suspension_appeals_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "suspension_appeals_user_id_created_at_idx"
ON "suspension_appeals"("user_id", "created_at");

CREATE INDEX "suspension_appeals_account_id_status_idx"
ON "suspension_appeals"("account_id", "status");

CREATE UNIQUE INDEX "suspension_appeals_one_open_per_account_key"
ON "suspension_appeals"("account_id")
WHERE "status" IN ('open', 'in_progress');

ALTER TABLE public.suspension_appeals ENABLE ROW LEVEL SECURITY;
