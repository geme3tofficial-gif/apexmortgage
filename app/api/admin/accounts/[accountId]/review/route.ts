import {
  AccountStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  MoneyMovementStatus,
  VerificationStatus,
  type Prisma,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { maximumLedgerBalance } from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class AccountReviewConflict extends Error {}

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
  const closureDestinationValue = body.closureDestinationAccountId;

  if (
    !isAccountStatus(status) ||
    !isVerificationStatus(verificationStatus) ||
    (transferAccess !== undefined && typeof transferAccess !== "boolean") ||
    (transferSuspended !== undefined && typeof transferSuspended !== "boolean") ||
    (closureDestinationValue !== undefined &&
      closureDestinationValue !== null &&
      typeof closureDestinationValue !== "string") ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 500
  ) {
    return Response.json(
      { error: "Provide valid review statuses and a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const closureDestinationAccountId =
    typeof closureDestinationValue === "string" && closureDestinationValue.trim()
      ? closureDestinationValue.trim()
      : null;
  if (
    (closureDestinationAccountId &&
      !uuidPattern.test(closureDestinationAccountId)) ||
    (status !== AccountStatus.CLOSED && closureDestinationAccountId)
  ) {
    return Response.json(
      { error: "Provide a valid destination only when closing the account." },
      { status: 400 },
    );
  }

  const reason = reasonValue.trim();

  const updatedAccount = await prisma.$transaction(async (transaction) => {
    const accountOwner = await transaction.account.findUnique({
      where: { id: accountId },
      select: { userId: true },
    });

    if (!accountOwner) {
      return "NOT_FOUND" as const;
    }

    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id
      FROM users
      WHERE id = ${accountOwner.userId}::uuid
      FOR UPDATE
    `;

    const accountLocks = Array.from(
      new Set(
        [accountId, closureDestinationAccountId].filter(
          (id): id is string => id !== null,
        ),
      ),
    ).sort();
    for (const id of accountLocks) {
      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id
        FROM accounts
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
    }

    const current = await transaction.account.findUnique({
      where: { id: accountId },
      select: {
        userId: true,
        accountType: true,
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
        balance: true,
        currency: true,
        isDemo: true,
      },
    });
    if (!current) {
      return "NOT_FOUND" as const;
    }

    let closureDestination: {
      id: string;
      accountNumber: string;
      currency: string;
      balance: Prisma.Decimal;
    } | null = null;
    let closureTransferAmount: Prisma.Decimal | null = null;

    if (status === AccountStatus.CLOSED) {
      const pendingMovement = await transaction.moneyMovementRequest.findFirst({
        where: {
          status: MoneyMovementStatus.PENDING,
          OR: [{ accountId }, { destinationAccountId: accountId }],
        },
        select: { id: true },
      });
      if (pendingMovement) {
        return "PENDING_MOVEMENT" as const;
      }

      if (current.balance.lt(0)) {
        return "NEGATIVE_BALANCE" as const;
      }

      if (current.balance.gt(0)) {
        if (current.isDemo) {
          return "DEMO_FUNDS" as const;
        }
        if (!closureDestinationAccountId) {
          return "DESTINATION_REQUIRED" as const;
        }

        const destination = await transaction.account.findFirst({
          where: {
            id: closureDestinationAccountId,
            userId: current.userId,
          },
          select: {
            id: true,
            accountNumber: true,
            currency: true,
            balance: true,
            isDemo: true,
            status: true,
            verificationStatus: true,
            transferAccess: true,
            transferSuspended: true,
          },
        });
        if (
          !destination ||
          destination.id === accountId ||
          destination.isDemo ||
          destination.status !== AccountStatus.ACTIVE ||
          destination.verificationStatus !== VerificationStatus.VERIFIED ||
          !destination.transferAccess ||
          destination.transferSuspended ||
          destination.currency.trim() !== current.currency.trim()
        ) {
          return "INELIGIBLE_DESTINATION" as const;
        }

        if (
          destination.balance.add(current.balance).gt(maximumLedgerBalance)
        ) {
          return "DESTINATION_LIMIT" as const;
        }

        closureDestination = destination;
        closureTransferAmount = current.balance;
      }
    }

    if (current.status === AccountStatus.CLOSED && status !== AccountStatus.CLOSED) {
      const existingOpenAccount = await transaction.account.findFirst({
        where: {
          userId: current.userId,
          accountType: current.accountType,
          status: { not: AccountStatus.CLOSED },
          id: { not: accountId },
        },
        select: { id: true },
      });
      if (existingOpenAccount) {
        return "ACCOUNT_TYPE_EXISTS" as const;
      }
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
      !transferAccessChanged &&
      !closureTransferAmount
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

    if (closureTransferAmount) {
      updateData.balance = current.balance.sub(closureTransferAmount);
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
        balance: current.balance,
        isDemo: current.isDemo,
      },
      data: updateData,
    });
    if (updated.count !== 1) {
      throw new AccountReviewConflict();
    }

    if (closureDestination && closureTransferAmount) {
      const destinationUpdate = await transaction.account.updateMany({
        where: {
          id: closureDestination.id,
          userId: current.userId,
          balance: closureDestination.balance,
          currency: closureDestination.currency,
          isDemo: false,
          status: AccountStatus.ACTIVE,
          verificationStatus: VerificationStatus.VERIFIED,
          transferAccess: true,
          transferSuspended: false,
        },
        data: {
          balance: closureDestination.balance.add(closureTransferAmount),
        },
      });
      if (destinationUpdate.count !== 1) {
        throw new AccountReviewConflict();
      }

      await transaction.ledgerTransaction.create({
        data: {
          type: LedgerTransactionType.INTERNAL_TRANSFER,
          adminActorUserId: actorUserId,
          reason,
          entries: {
            create: [
              {
                accountId,
                direction: LedgerEntryDirection.DEBIT,
                amount: closureTransferAmount,
              },
              {
                accountId: closureDestination.id,
                direction: LedgerEntryDirection.CREDIT,
                amount: closureTransferAmount,
              },
            ],
          },
        },
      });

      auditEntries.push({
        actorUserId,
        accountId,
        userId: current.userId,
        action: "ACCOUNT_CLOSURE_TRANSFERRED",
        previousValue: current.balance.toString(),
        newValue: current.balance.sub(closureTransferAmount).toString(),
        changedFields: `destination account ${closureDestination.accountNumber} · ${closureDestination.currency.trim()}`,
        reason,
      });
    }

    await transaction.adminAuditLog.createMany({ data: auditEntries });
    return "UPDATED" as const;
  }).catch((error: unknown) => {
    if (error instanceof AccountReviewConflict) {
      return "TRANSFER_CONFLICT" as const;
    }
    throw error;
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
  if (updatedAccount === "ACCOUNT_TYPE_EXISTS") {
    return Response.json(
      {
        error:
          "This customer already has an open account of this type. Close the other account before reopening this one.",
      },
      { status: 409 },
    );
  }
  if (updatedAccount === "DESTINATION_REQUIRED") {
    return Response.json(
      { error: "Choose an eligible live account to receive the full balance before closing." },
      { status: 409 },
    );
  }
  if (updatedAccount === "DEMO_FUNDS") {
    return Response.json(
      { error: "Demo funds cannot be transferred to a live account. Reduce the demo balance to zero first." },
      { status: 409 },
    );
  }
  if (updatedAccount === "NEGATIVE_BALANCE") {
    return Response.json(
      { error: "An account with a negative balance cannot be closed through this flow." },
      { status: 409 },
    );
  }
  if (updatedAccount === "INELIGIBLE_DESTINATION") {
    return Response.json(
      { error: "Choose another active, verified, live account with transfer access in the same currency." },
      { status: 409 },
    );
  }
  if (updatedAccount === "DESTINATION_LIMIT") {
    return Response.json(
      { error: "The destination account balance limit would be exceeded." },
      { status: 409 },
    );
  }
  if (updatedAccount === "PENDING_MOVEMENT") {
    return Response.json(
      { error: "Resolve pending movements for this account before closing it." },
      { status: 409 },
    );
  }
  if (updatedAccount === "TRANSFER_CONFLICT") {
    return Response.json(
      { error: "An account changed during the closure transfer. Refresh and retry." },
      { status: 409 },
    );
  }

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
