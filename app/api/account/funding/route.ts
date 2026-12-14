import { randomUUID } from "node:crypto";
import {
  AccountStatus,
  DemoFundingMethod,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

const maximumDemoAmount = new Prisma.Decimal("10000.00");
const fundingMethods: Record<string, DemoFundingMethod> = {
  bank_account: DemoFundingMethod.BANK_ACCOUNT,
  cryptocurrency: DemoFundingMethod.CRYPTOCURRENCY,
};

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
      { error: "Simulated funding is disabled outside development." },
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

  if (!isRecord(body) || typeof body.accountId !== "string") {
    return Response.json({ error: "Invalid account details." }, { status: 400 });
  }

  const amount = parseAmount(body.amount);
  const methodValue =
    typeof body.method === "string" ? body.method.toLowerCase() : null;
  const fundingMethod = methodValue ? fundingMethods[methodValue] : null;

  if (!amount) {
    return Response.json(
      { error: "Enter an amount between 0.01 and 10000.00." },
      { status: 400 },
    );
  }

  if (methodValue && !fundingMethod) {
    return Response.json({ error: "Choose a supported demo funding method." }, { status: 400 });
  }

  const result = await prisma.$transaction(async (transaction) => {
    const account = await transaction.account.findFirst({
      where: {
        id: body.accountId as string,
        userId,
        isDemo: true,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        transferAccess: true,
      },
      select: { id: true, balance: true },
    });

    if (!account) {
      return { error: "This account cannot receive simulated funding." };
    }

    const newBalance = account.balance.add(amount);
    const update = await transaction.account.updateMany({
      where: {
        id: account.id,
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
        type: LedgerTransactionType.DEMO_FUNDING,
        ...(fundingMethod ? { fundingMethod } : {}),
        initiatedByUserId: userId,
        reason: fundingMethod
          ? `Simulated development ${methodValue === "cryptocurrency" ? "cryptocurrency" : "bank-account"} funding.`
          : "Simulated development funding.",
        entries: {
          create: {
            accountId: account.id,
            direction: LedgerEntryDirection.CREDIT,
            amount,
          },
        },
      },
      select: { id: true },
    });

    return { balance: newBalance.toString(), transactionId: ledgerTransaction.id };
  });

  if ("error" in result) {
    return Response.json({ error: result.error }, { status: 403 });
  }

  return Response.json(result, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
