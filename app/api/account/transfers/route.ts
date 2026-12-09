import { randomUUID } from "node:crypto";
import {
  AccountStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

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

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  if (!isDemoModeEnabled()) {
    return Response.json(
      { error: "Simulated transfers are disabled outside development." },
      { status: 403 },
    );
  }

  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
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
    return Response.json({ error: "Invalid transfer details." }, { status: 400 });
  }

  const sourceAccountId = body.sourceAccountId;
  const destinationAccountNumber = body.destinationAccountNumber;
  const reasonValue = body.reason;
  const amount = parseAmount(body.amount);

  if (
    typeof sourceAccountId !== "string" ||
    typeof destinationAccountNumber !== "string" ||
    destinationAccountNumber.length < 8 ||
    destinationAccountNumber.length > 34 ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 500 ||
    !amount
  ) {
    return Response.json(
      { error: "Provide valid transfer details and a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const result = await prisma.$transaction(async (transaction) => {
    const source = await transaction.account.findFirst({
      where: {
        id: sourceAccountId,
        userId,
        isDemo: true,
        status: AccountStatus.ACTIVE,
        transferAccess: true,
      },
      select: {
        id: true,
        currency: true,
        balance: true,
      },
    });

    const destination = await transaction.account.findUnique({
      where: { accountNumber: destinationAccountNumber },
      select: {
        id: true,
        currency: true,
        balance: true,
        isDemo: true,
        status: true,
        transferAccess: true,
      },
    });

    if (!source || !destination) {
      return { error: "The source or destination account is unavailable." };
    }

    if (
      !destination.isDemo ||
      destination.status !== AccountStatus.ACTIVE ||
      !destination.transferAccess ||
      source.currency !== destination.currency ||
      source.id === destination.id
    ) {
      return { error: "The accounts are not eligible for this demo transfer." };
    }

    if (source.balance.lt(amount)) {
      return { error: "The source account has insufficient demo funds." };
    }

    const sourceBalance = source.balance.sub(amount);
    const destinationBalance = destination.balance.add(amount);
    const debit = await transaction.account.updateMany({
      where: {
        id: source.id,
        balance: source.balance,
        status: AccountStatus.ACTIVE,
        transferAccess: true,
      },
      data: { balance: sourceBalance },
    });

    if (debit.count !== 1) {
      throw new Error("The source account changed during transfer. Retry.");
    }

    const credit = await transaction.account.updateMany({
      where: {
        id: destination.id,
        balance: destination.balance,
        status: AccountStatus.ACTIVE,
        transferAccess: true,
      },
      data: { balance: destinationBalance },
    });

    if (credit.count !== 1) {
      throw new Error("The destination account changed during transfer. Retry.");
    }

    const ledgerTransaction = await transaction.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        type: LedgerTransactionType.DEMO_TRANSFER,
        initiatedByUserId: userId,
        reason: reasonValue.trim(),
        entries: {
          create: [
            {
              accountId: source.id,
              direction: LedgerEntryDirection.DEBIT,
              amount,
            },
            {
              accountId: destination.id,
              direction: LedgerEntryDirection.CREDIT,
              amount,
            },
          ],
        },
      },
      select: { id: true },
    });

    return {
      transactionId: ledgerTransaction.id,
      sourceBalance: sourceBalance.toString(),
    };
  });

  if ("error" in result) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  return Response.json(result, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
