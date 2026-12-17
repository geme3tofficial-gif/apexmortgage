import { randomUUID } from "node:crypto";
import {
  AccountStatus,
  AdminAuditAction,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { currencyMinorUnits } from "@/lib/currencies";
import {
  isResendConfigured,
  sendAdminAdjustmentNotification,
} from "@/lib/email/admin-adjustment";
import {
  createCustomerBalanceNotification,
  customerNotificationSchemaNotReadyResponse,
  isCustomerNotificationSchemaNotReady,
} from "@/lib/customer-notifications";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maximumBalance = new Prisma.Decimal("99999999999999999.99");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAmount(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(value)
  ) {
    return null;
  }
  const amount = new Prisma.Decimal(value);
  return amount.gt(0) && amount.lte(maximumBalance) ? amount : null;
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/users/[userId]/funding">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  const actorUserId = await getAuthenticatedUserId();
  if (!actorUserId) {
    return Response.json({ error: "Administrator access is required." }, { status: 401 });
  }
  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });
  if (!adminRole) {
    return Response.json({ error: "Administrator access is required." }, { status: 401 });
  }

  const { userId } = await context.params;
  if (!uuidPattern.test(userId)) {
    return Response.json({ error: "Invalid user ID." }, { status: 400 });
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
    return Response.json({ error: "Invalid funding details." }, { status: 400 });
  }

  const accountId = body.accountId;
  const direction = body.direction;
  const amount = parseAmount(body.amount);
  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  if (
    typeof accountId !== "string" ||
    !uuidPattern.test(accountId) ||
    (direction !== "CREDIT" && direction !== "DEBIT") ||
    !amount ||
    description.length < 8 ||
    description.length > 500
  ) {
    return Response.json(
      { error: "Select an account and provide a valid amount and description (8–500 characters)." },
      { status: 400 },
    );
  }

  let result;
  try {
    result = await prisma.$transaction(async (transaction) => {
    const account = await transaction.account.findFirst({
      where: { id: accountId, userId },
      select: {
        id: true,
        userId: true,
        accountNumber: true,
        balance: true,
        currency: true,
        status: true,
        verificationStatus: true,
        user: { select: { firstName: true } },
      },
    });
    if (!account) return { error: "That account is not linked to this user." };
    if (
      account.status !== AccountStatus.ACTIVE ||
      account.verificationStatus !== VerificationStatus.VERIFIED
    ) {
      return { error: "Funding is limited to active, verified accounts." };
    }
    if (amount.decimalPlaces() > currencyMinorUnits(account.currency.trim())) {
      return { error: "This account currency only supports whole-unit amounts." };
    }

    const emailRows = await transaction.$queryRaw<Array<{ email: string }>>`
      SELECT email FROM auth.users WHERE id = ${userId}::uuid LIMIT 1
    `;
    const recipientEmail = emailRows[0]?.email;

    if (direction === "DEBIT" && account.balance.lt(amount)) {
      return { error: "The account has insufficient funds for this debit." };
    }
    const newBalance =
      direction === "CREDIT"
        ? account.balance.add(amount)
        : account.balance.sub(amount);
    if (newBalance.lt(0) || newBalance.gt(maximumBalance)) {
      return { error: "The resulting account balance is outside the supported range." };
    }
    const update = await transaction.account.updateMany({
      where: {
        id: account.id,
        userId,
        balance: account.balance,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
      },
      data: { balance: newBalance },
    });
    if (update.count !== 1) {
      throw new Error("The account changed during funding. Refresh and retry.");
    }

    const ledgerTransaction = await transaction.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        type: LedgerTransactionType.ADMIN_ADJUSTMENT,
        adminActorUserId: actorUserId,
        reason: description,
        entries: {
          create: {
            accountId,
            direction:
              direction === "CREDIT"
                ? LedgerEntryDirection.CREDIT
                : LedgerEntryDirection.DEBIT,
            amount,
          },
        },
      },
      select: { id: true },
    });
    const ledgerDirection =
      direction === "CREDIT"
        ? LedgerEntryDirection.CREDIT
        : LedgerEntryDirection.DEBIT;
    const customerNotification = await createCustomerBalanceNotification(
      transaction,
      {
        userId,
        accountId,
        ledgerTransactionId: ledgerTransaction.id,
        accountNumberLastFour: account.accountNumber.slice(-4),
        currency: account.currency,
        direction: ledgerDirection,
        amount,
        newBalance,
        reason: description,
      },
    );
    const emailNotification =
      recipientEmail && isResendConfigured()
        ? await transaction.adminAdjustmentNotification.create({
            data: {
              ledgerTransactionId: ledgerTransaction.id,
              userId,
              accountId,
              recipientEmail,
              recipientFirstName: account.user.firstName,
              accountNumberLastFour: account.accountNumber.slice(-4),
              currency: account.currency,
              direction: ledgerDirection,
              amount,
              previousBalance: account.balance,
              newBalance,
              reason: description,
            },
            select: { id: true },
          })
        : null;
    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        accountId,
        userId,
        action: AdminAuditAction.ADMIN_BALANCE_ADJUSTMENT,
        previousValue: account.balance.toString(),
        newValue: newBalance.toString(),
        changedFields: "balance",
        reason: description,
      },
    });

    return {
      transactionId: ledgerTransaction.id,
      customerNotificationId: customerNotification.id,
      emailNotificationId: emailNotification?.id ?? null,
      previousBalance: account.balance.toString(),
      newBalance: newBalance.toString(),
      currency: account.currency,
    };
    });
  } catch (error) {
    if (isCustomerNotificationSchemaNotReady(error)) {
      return customerNotificationSchemaNotReadyResponse();
    }
    throw error;
  }

  if ("error" in result) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  const { emailNotificationId, ...fundingResult } = result;
  const notification = emailNotificationId
    ? await sendAdminAdjustmentNotification(emailNotificationId)
    : null;
  return Response.json(
    {
      ...fundingResult,
      notification: notification
        ? {
            id: emailNotificationId,
            status: notification.status,
            error: notification.error ?? null,
          }
        : null,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
