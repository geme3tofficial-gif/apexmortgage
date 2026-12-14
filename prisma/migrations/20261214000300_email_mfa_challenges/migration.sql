CREATE TABLE "email_mfa_challenges" (
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_mfa_challenges_pkey" PRIMARY KEY ("session_id")
);

CREATE INDEX "email_mfa_challenges_user_id_created_at_idx"
    ON "email_mfa_challenges"("user_id", "created_at");

CREATE INDEX "email_mfa_challenges_expires_at_idx"
    ON "email_mfa_challenges"("expires_at");

ALTER TABLE "email_mfa_challenges" ENABLE ROW LEVEL SECURITY;
