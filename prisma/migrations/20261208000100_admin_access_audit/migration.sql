-- CreateEnum
CREATE TYPE "admin_audit_action" AS ENUM (
    'ACCOUNT_STATUS_CHANGED',
    'VERIFICATION_STATUS_CHANGED'
);

-- CreateTable
CREATE TABLE "admin_roles" (
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "action" "admin_audit_action" NOT NULL,
    "previous_value" VARCHAR(32) NOT NULL,
    "new_value" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_audit_logs_account_id_created_at_idx"
ON "admin_audit_logs"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_actor_user_id_created_at_idx"
ON "admin_audit_logs"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "admin_audit_logs"
ADD CONSTRAINT "admin_audit_logs_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- These tables are accessed by the server-side Prisma DAL only.
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
