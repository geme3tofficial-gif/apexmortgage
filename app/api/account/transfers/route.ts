import { randomUUID } from "node:crypto";
import {
  AccountStatus,
  ExternalTransferRail,
  ExternalTransferStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

const maximumDemoAmount = new Prisma.Decimal("10000.00");
const transferSuspensionMessage =
  "Your account has been temporarily suspended due to our money transfer policy. Please contact an administrator.";
const externalTransferRails: Record<string, ExternalTransferRail> = {
  ach: ExternalTransferRail.ACH,
  wire: ExternalTransferRail.WIRE,
  swift: ExternalTransferRail.SWIFT,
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

async function createExternalDemoTransfer(
  userId: string,
  body: Record<string, unknown>,
) {
  const sourceAccountId = body.sourceAccountId;
  const recipientId = body.recipientId;
  const amount = parseAmount(body.amount);
  const railValue = typeof body.rail === "string" ? body.rail.toLowerCase() : "";
  const rail = externalTransferRails[railValue];
  const description =
    typeof body.description === "string" ? body.description.trim() : "";

  if (
    typeof sourceAccountId !== "string" ||
    typeof recipientId !== "string" ||
    !amount ||
    !rail ||
    description.length > 255
  ) {
    return Response.json(
      { error: "Provide a recipient, source account, transfer method, and valid amount." },
      { status: 400 },
    );
  }

  const result = await prisma.$transaction(async (transaction) => {
    const [source, recipient] = await Promise.all([
      transaction.account.findFirst({
        where: {
          id: sourceAccountId,
          userId,
          isDemo: true,
        },
        select: {
          id: true,
          currency: true,
          balance: true,
          status: true,
          verificationStatus: true,
          transferAccess: true,
          transferSuspended: true,
        },
      }),
      transaction.recipient.findFirst({
        where: { id: recipientId, userId, isActive: true },
        select: { id: true },
      }),
    ]);

    if (!source || !recipient) {
      return { error: "The source account or recipient is unavailable." };
    }

    if (source.transferSuspended) {
      return { error: transferSuspensionMessage, code: "TRANSFER_SUSPENDED" };
    }

    if (
      source.status !== AccountStatus.ACTIVE ||
      source.verificationStatus !== VerificationStatus.VERIFIED ||
      !source.transferAccess
    ) {
      return { error: "The source account or recipient is unavailable." };
    }

    if (source.balance.lt(amount)) {
      return { error: "The source account has insufficient demo funds." };
    }

    const sourceBalance = source.balance.sub(amount);
    const debit = await transaction.account.updateMany({
      where: {
        id: source.id,
        userId,
        balance: source.balance,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        transferAccess: true,
        transferSuspended: false,
      },
      data: { balance: sourceBalance },
    });

    if (debit.count !== 1) {
      throw new Error("The source account changed during transfer. Refresh and retry.");
    }

    const ledgerTransaction = await transaction.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        type: LedgerTransactionType.DEMO_EXTERNAL_TRANSFER,
        initiatedByUserId: userId,
        reason: description || `Simulated ${railValue.toUpperCase()} transfer.`,
        entries: {
          create: {
            accountId: source.id,
            direction: LedgerEntryDirection.DEBIT,
            amount,
          },
        },
      },
      select: { id: true },
    });

    const transfer = await transaction.externalTransfer.create({
      data: {
        userId,
        accountId: source.id,
        recipientId: recipient.id,
        ledgerTransactionId: ledgerTransaction.id,
        rail,
        amount,
        currency: source.currency,
        description: description || `Simulated ${railValue.toUpperCase()} transfer.`,
        status: ExternalTransferStatus.SIMULATED,
      },
      select: { id: true, status: true },
    });

    return {
      transferId: transfer.id,
      status: transfer.status,
      sourceBalance: sourceBalance.toString(),
    };
  });

  if ("error" in result) {
    const code = "code" in result ? result.code : undefined;
    return Response.json(
      { error: result.error, ...(code ? { code } : {}) },
      { status: code === "TRANSFER_SUSPENDED" ? 423 : 400 },
    );
  }

  return Response.json(result, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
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

  if (body.transferType === "external") {
    return createExternalDemoTransfer(userId, body);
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
      },
      select: {
        id: true,
        currency: true,
        balance: true,
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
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
        verificationStatus: true,
        transferAccess: true,
      },
    });

    if (!source || !destination) {
      return { error: "The source or destination account is unavailable." };
    }

    if (source.transferSuspended) {
      return { error: transferSuspensionMessage, code: "TRANSFER_SUSPENDED" };
    }

    if (
      source.status !== AccountStatus.ACTIVE ||
      source.verificationStatus !== VerificationStatus.VERIFIED ||
      !source.transferAccess
    ) {
      return { error: "The source or destination account is unavailable." };
    }

    if (
      !destination.isDemo ||
      destination.status !== AccountStatus.ACTIVE ||
      destination.verificationStatus !== VerificationStatus.VERIFIED ||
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
        verificationStatus: VerificationStatus.VERIFIED,
        transferAccess: true,
        transferSuspended: false,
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
        verificationStatus: VerificationStatus.VERIFIED,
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
    const code = "code" in result ? result.code : undefined;
    return Response.json(
      { error: result.error, ...(code ? { code } : {}) },
      { status: code === "TRANSFER_SUSPENDED" ? 423 : 400 },
    );
  }

  return Response.json(result, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
