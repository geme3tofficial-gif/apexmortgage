import {
  AccountStatus,
  VerificationStatus,
  type Prisma,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAccountStatus(value: unknown): value is AccountStatus {
  return (
    value === AccountStatus.ACTIVE ||
    value === AccountStatus.RESTRICTED ||
    value === AccountStatus.CLOSED
  );
}

function isVerificationStatus(value: unknown): value is VerificationStatus {
  return (
    value === VerificationStatus.PENDING ||
    value === VerificationStatus.VERIFIED ||
    value === VerificationStatus.REJECTED
  );
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/accounts/[accountId]/review">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await getAuthenticatedUserId();

  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });

  if (!adminRole) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const { accountId } = await context.params;

  if (!uuidPattern.test(accountId)) {
    return Response.json({ error: "Invalid account ID." }, { status: 400 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    throw error;
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const status = body.status;
  const verificationStatus = body.verificationStatus;
  const transferAccess = body.transferAccess;
  const transferSuspended = body.transferSuspended;
  const reasonValue = body.reason;

  if (
    !isAccountStatus(status) ||
    !isVerificationStatus(verificationStatus) ||
    (transferAccess !== undefined && typeof transferAccess !== "boolean") ||
    (transferSuspended !== undefined && typeof transferSuspended !== "boolean") ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 500
  ) {
    return Response.json(
      { error: "Provide valid review statuses and a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const reason = reasonValue.trim();

  const updatedAccount = await prisma.$transaction(async (transaction) => {
    const current = await transaction.account.findUnique({
      where: { id: accountId },
      select: {
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
      },
    });

    if (!current) {
      return "NOT_FOUND" as const;
    }

    const statusChanged = current.status !== status;
    const verificationChanged = current.verificationStatus !== verificationStatus;
    const transferSuspensionValue =
      typeof transferSuspended === "boolean"
        ? transferSuspended
        : current.transferSuspended;
    const suspensionChanged =
      current.transferSuspended !== transferSuspensionValue;
    const canEnableTransferAccess =
      status === AccountStatus.ACTIVE &&
      verificationStatus === VerificationStatus.VERIFIED &&
      !transferSuspensionValue;
    const explicitEnableRequested =
      transferAccess === true && !current.transferAccess;

    if (explicitEnableRequested && !canEnableTransferAccess) {
      return "INELIGIBLE" as const;
    }

    const transferAccessValue =
      transferAccess === false
        ? false
        : canEnableTransferAccess && (transferAccess ?? current.transferAccess);
    const transferAccessChanged =
      current.transferAccess !== transferAccessValue;

    if (
      !statusChanged &&
      !verificationChanged &&
      !suspensionChanged &&
      !transferAccessChanged
    ) {
      return "UPDATED" as const;
    }

    const updateData: Prisma.AccountUpdateManyMutationInput = {};
    const auditEntries: Prisma.AdminAuditLogCreateManyInput[] = [];

    if (statusChanged) {
      updateData.status = status;
      updateData.statusReason = status === AccountStatus.ACTIVE ? null : reason;
      auditEntries.push({
        actorUserId,
        accountId,
        action: "ACCOUNT_STATUS_CHANGED",
        previousValue: current.status,
        newValue: status,
        reason,
      });
    }

    if (verificationChanged) {
      updateData.verificationStatus = verificationStatus;
      auditEntries.push({
        actorUserId,
        accountId,
        action: "VERIFICATION_STATUS_CHANGED",
        previousValue: current.verificationStatus,
        newValue: verificationStatus,
        reason,
      });
    }

    if (suspensionChanged) {
      updateData.transferSuspended = transferSuspensionValue;
      updateData.transferSuspensionReason = transferSuspensionValue ? reason : null;
      auditEntries.push({
        actorUserId,
        accountId,
        action: "TRANSFER_SUSPENSION_CHANGED",
        previousValue: current.transferSuspended ? "SUSPENDED" : "ACTIVE",
        newValue: transferSuspensionValue ? "SUSPENDED" : "ACTIVE",
        reason,
      });
    }

    if (transferAccessChanged) {
      updateData.transferAccess = transferAccessValue;
      auditEntries.push({
        actorUserId,
        accountId,
        action: "TRANSFER_ACCESS_CHANGED",
        previousValue: current.transferAccess ? "ENABLED" : "DISABLED",
        newValue: transferAccessValue ? "ENABLED" : "DISABLED",
        changedFields: "transferAccess",
        reason,
      });
    }

    const updated = await transaction.account.updateMany({
      where: {
        id: accountId,
        status: current.status,
        verificationStatus: current.verificationStatus,
        transferAccess: current.transferAccess,
        transferSuspended: current.transferSuspended,
      },
      data: updateData,
    });

    if (updated.count !== 1) {
      throw new Error("The account changed during review. Refresh and retry.");
    }

    await transaction.adminAuditLog.createMany({ data: auditEntries });
    return "UPDATED" as const;
  });

  if (updatedAccount === "NOT_FOUND") {
    return Response.json({ error: "Account not found." }, { status: 404 });
  }

  if (updatedAccount === "INELIGIBLE") {
    return Response.json(
      {
        error:
          "Transfer access can only be enabled for an active, verified account with no outgoing-transfer suspension.",
      },
      { status: 400 },
    );
  }

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
