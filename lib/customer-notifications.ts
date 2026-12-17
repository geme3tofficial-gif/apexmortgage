import "server-only";

import {
  CustomerNotificationType,
  LedgerEntryDirection,
  Prisma,
} from "@/generated/prisma/client";
import type { Prisma as PrismaNamespace } from "@/generated/prisma/client";
import { currencyMinorUnits } from "@/lib/currencies";

export function isCustomerNotificationSchemaNotReady(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

export function customerNotificationSchemaNotReadyResponse() {
  return Response.json(
    {
      error:
        "Customer notification storage is not installed. Apply the pending migration with npm run db:migrate:deploy.",
    },
    { status: 503 },
  );
}

export async function createCustomerBalanceNotification(
  transaction: PrismaNamespace.TransactionClient,
  input: {
    userId: string;
    accountId: string;
    ledgerTransactionId: string;
    accountNumberLastFour: string;
    currency: string;
    direction: LedgerEntryDirection;
    amount: Prisma.Decimal;
    newBalance: Prisma.Decimal;
    reason: string;
  },
) {
  const currency = input.currency.trim();
  const credited = input.direction === LedgerEntryDirection.CREDIT;
  const fractionDigits = currencyMinorUnits(currency);
  const action = credited ? "credited" : "debited";

  return transaction.customerNotification.create({
    data: {
      userId: input.userId,
      accountId: input.accountId,
      ledgerTransactionId: input.ledgerTransactionId,
      type: CustomerNotificationType.ACCOUNT_BALANCE_UPDATE,
      title: credited ? "Account credited" : "Account debited",
      message: [
        `Your account ending ${input.accountNumberLastFour} was ${action} ${currency} ${input.amount.toFixed(fractionDigits)}.`,
        `New balance: ${currency} ${input.newBalance.toFixed(fractionDigits)}.`,
        `Description: ${input.reason}`,
      ].join(" "),
    },
    select: { id: true },
  });
}
