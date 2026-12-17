import {
  AccountStatus,
  AdminAuditAction,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
} from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { currencyMinorUnits } from "@/lib/currencies";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";
import {
  isResendConfigured,
  sendAdminAdjustmentNotification,
} from "@/lib/email/admin-adjustment";
import {
  createCustomerBalanceNotification,
  customerNotificationSchemaNotReadyResponse,
  isCustomerNotificationSchemaNotReady,
} from "@/lib/customer-notifications";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maximumDemoAmount = new Prisma.Decimal("10000.00");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseAmount(value: unknown): Prisma.Decimal | null {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value)
  ) {
    return null;
  }

  const amount = new Prisma.Decimal(value);
  return amount.gt(0) && amount.lte(maximumDemoAmount) ? amount : null;
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/accounts/[accountId]/adjustments">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  if (!isDemoModeEnabled()) {
    return Response.json(
      { error: "Demo balance adjustments are disabled outside development." },
      { status: 403 },
    );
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
    return Response.json({ error: "Invalid adjustment details." }, { status: 400 });
  }

  const direction = body.direction;
  const amount = parseAmount(body.amount);
  const reasonValue = body.reason;

  if (
    (direction !== "CREDIT" && direction !== "DEBIT") ||
    !amount ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 500
  ) {
    return Response.json(
      { error: "Provide a valid amount, direction, and reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  let result;
  try {
    result = await prisma.$transaction(async (transaction) => {
    const account = await transaction.account.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        userId: true,
        balance: true,
        currency: true,
        isDemo: true,
        status: true,
        accountNumber: true,
        user: { select: { firstName: true } },
      },
    });

    if (!account || !account.isDemo) {
      return { error: "Only synthetic demo accounts can be adjusted." };
    }
    if (amount.decimalPlaces() > currencyMinorUnits(account.currency.trim())) {
      return { error: "Yen adjustment amounts must be whole numbers." };
    }

    if (account.status === AccountStatus.CLOSED) {
      return { error: "Closed accounts cannot be adjusted." };
    }

    const emailRows = await transaction.$queryRaw<Array<{ email: string }>>`
      SELECT email
      FROM auth.users
      WHERE id = ${account.userId}::uuid
      LIMIT 1
    `;
    const recipientEmail = emailRows[0]?.email;

    if (direction === "DEBIT" && account.balance.lt(amount)) {
      return { error: "The account has insufficient demo funds." };
    }

    const newBalance =
      direction === "CREDIT"
        ? account.balance.add(amount)
        : account.balance.sub(amount);
    const update = await transaction.account.updateMany({
      where: { id: account.id, balance: account.balance, isDemo: true },
      data: { balance: newBalance },
    });

    if (update.count !== 1) {
      throw new Error("The account changed during adjustment. Refresh and retry.");
    }

    const ledgerTransaction = await transaction.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        type: LedgerTransactionType.ADMIN_ADJUSTMENT,
        adminActorUserId: actorUserId,
        reason: reasonValue.trim(),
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
        userId: account.userId,
        accountId: account.id,
        ledgerTransactionId: ledgerTransaction.id,
        accountNumberLastFour: account.accountNumber.slice(-4),
        currency: account.currency,
        direction: ledgerDirection,
        amount,
        newBalance,
        reason: reasonValue.trim(),
      },
    );
    const emailNotification =
      recipientEmail && isResendConfigured()
        ? await transaction.adminAdjustmentNotification.create({
            data: {
              ledgerTransactionId: ledgerTransaction.id,
              userId: account.userId,
              accountId: account.id,
              recipientEmail,
              recipientFirstName: account.user.firstName,
              accountNumberLastFour: account.accountNumber.slice(-4),
              currency: account.currency,
              direction: ledgerDirection,
              amount,
              previousBalance: account.balance,
              newBalance,
              reason: reasonValue.trim(),
            },
            select: { id: true },
          })
        : null;

    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        accountId,
        userId: account.userId,
        action: AdminAuditAction.DEMO_LEDGER_ADJUSTMENT,
        previousValue: account.balance.toString(),
        newValue: newBalance.toString(),
        changedFields: "balance",
        reason: reasonValue.trim(),
      },
    });

    return {
      transactionId: ledgerTransaction.id,
      previousBalance: account.balance.toString(),
      newBalance: newBalance.toString(),
      currency: account.currency,
      customerNotificationId: customerNotification.id,
      emailNotificationId: emailNotification?.id ?? null,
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

  const notification = result.emailNotificationId
    ? await sendAdminAdjustmentNotification(result.emailNotificationId)
    : null;

  return Response.json(
    {
      transactionId: result.transactionId,
      previousBalance: result.previousBalance,
      newBalance: result.newBalance,
      currency: result.currency,
      customerNotificationId: result.customerNotificationId,
      notification: notification
        ? {
            id: result.emailNotificationId,
            status: notification.status,
            error: notification.error ?? null,
          }
        : null,
    },
    {
    status: 201,
    headers: { "Cache-Control": "no-store" },
    },
  );
}
