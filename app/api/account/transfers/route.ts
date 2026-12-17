import { randomUUID } from "node:crypto";
import {
  ExternalTransferRail,
  ExternalTransferStatus,
  AccountStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  MoneyMovementType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
} from "@/lib/dashboard/request";
import { currencyMinorUnits } from "@/lib/currencies";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

const maximumAmount = new Prisma.Decimal("99999999999999999.99");
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseAmount(value: unknown): Prisma.Decimal | null {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(value)
  ) {
    return null;
  }

  const amount = new Prisma.Decimal(value);
  return amount.gt(0) && amount.lte(maximumAmount) ? amount : null;
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid transfer details." }, { status: 400 });
  }

  const sourceAccountId = body.sourceAccountId;
  const destinationAccountId = body.destinationAccountId;
  const recipientId = body.recipientId;
  const railValue = body.rail;
  const requestedRail =
    railValue === "ACH"
      ? ExternalTransferRail.ACH
      : railValue === "WIRE"
        ? ExternalTransferRail.WIRE
        : railValue === "SWIFT"
          ? ExternalTransferRail.SWIFT
          : null;
  const amount = parseAmount(body.amount);
  const description =
    typeof body.description === "string" ? body.description.trim() : "";

  if (
    typeof sourceAccountId !== "string" ||
    !uuidPattern.test(sourceAccountId) ||
    (destinationAccountId !== undefined &&
      (typeof destinationAccountId !== "string" ||
        !uuidPattern.test(destinationAccountId))) ||
    (recipientId !== undefined &&
      (typeof recipientId !== "string" || !uuidPattern.test(recipientId))) ||
    (railValue !== undefined && !requestedRail) ||
    (typeof destinationAccountId === "string" && railValue !== undefined) ||
    (typeof destinationAccountId === "string") === (typeof recipientId === "string") ||
    !amount ||
    description.length > 500
  ) {
    return Response.json(
      { error: "Provide an eligible source and destination account, and a valid amount." },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const recipientPromise =
        typeof recipientId === "string"
          ? transaction.recipient.findFirst({
              where: {
                id: recipientId,
                userId: auth.userId,
                isActive: true,
              },
              select: {
                id: true,
                accountHolderName: true,
                rail: true,
                internalAccountId: true,
                internalAccount: {
                  select: {
                    id: true,
                    userId: true,
                    balance: true,
                    currency: true,
                    isDemo: true,
                    status: true,
                    verificationStatus: true,
                    transferAccess: true,
                    transferSuspended: true,
                  },
                },
              },
            })
          : Promise.resolve(null);
      const destinationPromise =
        typeof destinationAccountId === "string"
          ? transaction.account.findFirst({
              where: {
                id: destinationAccountId,
                userId: auth.userId,
              },
              select: {
                id: true,
                userId: true,
                balance: true,
                currency: true,
                isDemo: true,
                status: true,
                verificationStatus: true,
                transferAccess: true,
                transferSuspended: true,
              },
            })
          : Promise.resolve(null);

      const [source, destination, recipient] = await Promise.all([
        transaction.account.findFirst({
          where: {
            id: sourceAccountId,
            userId: auth.userId,
            isDemo: false,
            status: AccountStatus.ACTIVE,
            verificationStatus: VerificationStatus.VERIFIED,
            transferAccess: true,
            transferSuspended: false,
          },
          select: { id: true, balance: true, currency: true },
        }),
        destinationPromise,
        recipientPromise,
      ]);

      if (!source) {
        return { error: "The source account or recipient is unavailable." };
      }

      if (amount.decimalPlaces() > currencyMinorUnits(source.currency.trim())) {
        return { error: "Yen transfer amounts must be whole numbers." };
      }
      if (source.balance.lt(amount)) {
        return { error: "The source account has insufficient funds." };
      }

      const externalRecipient =
        recipient && recipient.internalAccountId === null;
      if (externalRecipient) {
        if (
          !requestedRail ||
          recipient.rail !== requestedRail ||
          !recipient.rail
        ) {
          return { error: "Choose the transfer rail saved for this beneficiary." };
        }

        const debit = await transaction.account.updateMany({
          where: {
            id: source.id,
            userId: auth.userId,
            balance: source.balance,
            isDemo: false,
            status: AccountStatus.ACTIVE,
            verificationStatus: VerificationStatus.VERIFIED,
            transferAccess: true,
            transferSuspended: false,
          },
          data: { balance: source.balance.sub(amount) },
        });
        if (debit.count !== 1) {
          return { error: "The sending account changed. Refresh and retry." };
        }

        const reason = description || `${requestedRail} transfer to ${recipient.accountHolderName}`;
        const ledgerTransaction = await transaction.ledgerTransaction.create({
          data: {
            id: randomUUID(),
            type: LedgerTransactionType.EXTERNAL_TRANSFER_PENDING,
            initiatedByUserId: auth.userId,
            reason,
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
        await transaction.externalTransfer.create({
          data: {
            userId: auth.userId,
            accountId: source.id,
            recipientId: recipient.id,
            ledgerTransactionId: ledgerTransaction.id,
            rail: requestedRail,
            amount,
            currency: source.currency,
            description: reason,
            status: ExternalTransferStatus.PENDING,
          },
        });
        const movement = await transaction.moneyMovementRequest.create({
          data: {
            id: randomUUID(),
            type: MoneyMovementType.WALLET_TRANSFER,
            accountId: source.id,
            recipientId: recipient.id,
            rail: requestedRail,
            ledgerTransactionId: ledgerTransaction.id,
            requestedByUserId: auth.userId,
            amount,
            currency: source.currency,
            reason,
          },
          select: { id: true, status: true, createdAt: true },
        });

        return {
          requestId: movement.id,
          status: movement.status,
          createdAt: movement.createdAt.toISOString(),
          external: true,
          fundsReserved: true,
        };
      }

      const internalDestination =
        destination ?? recipient?.internalAccount ?? null;
      if (
        !internalDestination ||
        internalDestination.id === source.id ||
        internalDestination.isDemo ||
        internalDestination.status !== AccountStatus.ACTIVE ||
        internalDestination.verificationStatus !== VerificationStatus.VERIFIED ||
        !internalDestination.transferAccess ||
        internalDestination.transferSuspended ||
        source.currency.trim() !== internalDestination.currency.trim()
      ) {
        return { error: "The source account or recipient is unavailable." };
      }

      if (internalDestination.balance.add(amount).gt(maximumAmount)) {
        return { error: "The recipient account balance limit would be exceeded." };
      }

      const movement = await transaction.moneyMovementRequest.create({
        data: {
          id: randomUUID(),
          type: MoneyMovementType.WALLET_TRANSFER,
          accountId: source.id,
          destinationAccountId: internalDestination.id,
          requestedByUserId: auth.userId,
          amount,
          currency: source.currency,
          reason: description || "Internal wallet transfer",
        },
        select: { id: true, status: true, createdAt: true },
      });

      return {
        requestId: movement.id,
        status: movement.status,
        createdAt: movement.createdAt.toISOString(),
      };
    });

    if ("error" in result) {
      return Response.json({ error: result.error }, { status: 400 });
    }

    return Response.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}
