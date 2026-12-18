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
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidTransactionPin, verifyTransactionPin } from "@/lib/transaction-pin";
import { createCustomerBalanceNotification } from "@/lib/customer-notifications";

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
  const transactionPin = body.transactionPin;
  const authenticatorCode =
    typeof body.authenticatorCode === "string" ? body.authenticatorCode.trim() : "";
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

  if (!isValidTransactionPin(transactionPin)) {
    return Response.json(
      { error: "Enter your transaction PIN." },
      { status: 400 },
    );
  }
  const security = await prisma.userSecurity.findUnique({
    where: { userId: auth.userId },
    select: {
      transactionPinHash: true,
      transactionPinFailedAttempts: true,
      lockedAt: true,
    },
  });
  if (security?.lockedAt) {
    return Response.json(
      { error: "Invalid transaction PIN. This account is locked; contact an administrator." },
      { status: 423 },
    );
  }
  if (!verifyTransactionPin(transactionPin, security?.transactionPinHash)) {
    const failedAttempts = (security?.transactionPinFailedAttempts ?? 0) + 1;
    if (failedAttempts >= 3) {
      await prisma.userSecurity.upsert({
        where: { userId: auth.userId },
        create: {
          userId: auth.userId,
          transactionPinFailedAttempts: 3,
          lockedAt: new Date(),
          lockReason: "TRANSACTION_PIN_ATTEMPTS",
        },
        update: {
          transactionPinFailedAttempts: 3,
          lockedAt: new Date(),
          lockReason: "TRANSACTION_PIN_ATTEMPTS",
        },
      });
      return Response.json(
        { error: "Invalid transaction PIN. Three attempts used; account locked.", code: "ACCOUNT_LOCKED" },
        { status: 423 },
      );
    }
    await prisma.userSecurity.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, transactionPinFailedAttempts: failedAttempts },
      update: { transactionPinFailedAttempts: failedAttempts },
    });
    const remainingAttempts = 3 - failedAttempts;
    return Response.json(
      {
        error: "Invalid transaction PIN",
        remainingAttempts,
        code: "INVALID_TRANSACTION_PIN",
      },
      { status: 401 },
    );
  }
  if ((security?.transactionPinFailedAttempts ?? 0) > 0) {
    await prisma.userSecurity.update({
      where: { userId: auth.userId },
      data: { transactionPinFailedAttempts: 0 },
    });
  }

  try {
    const isExternal = typeof recipientId === "string" && requestedRail !== null;
    if (isExternal) {
      if (!/^\d{6}$/.test(authenticatorCode)) {
        return Response.json(
          { error: "Enter the six-digit authenticator code for this transfer." },
          { status: 400 },
        );
      }
      const supabase = await createSupabaseServerClient();
      const { data: factors, error: factorsError } =
        await supabase.auth.mfa.listFactors();
      if (factorsError) {
        return Response.json({ error: "Could not load authenticator factors." }, { status: 500 });
      }
      const factor = factors.totp.find((item) => item.status === "verified");
      if (!factor) {
        return Response.json(
          { error: "A verified authenticator app is required for external transfers." },
          { status: 400 },
        );
      }
      const { error: verifyError } =
        await supabase.auth.mfa.challengeAndVerify({
          factorId: factor.id,
          code: authenticatorCode,
        });
      if (verifyError) {
        return Response.json(
          { error: "The authenticator code is incorrect." },
          { status: 401 },
        );
      }
    }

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
          select: {
            id: true,
            balance: true,
            currency: true,
            spendingLimit: true,
            spent: true,
          },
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

      if (
        source.spendingLimit &&
        source.spent.add(amount).gt(source.spendingLimit)
      ) {
        return {
          error: "This transfer exceeds the spending limit set for the source account.",
        };
      }

      const sourceBalance = source.balance.sub(amount);
      const destinationBalance = internalDestination.balance.add(amount);
      const sourceSpent = source.spent.add(amount);
      const debit = await transaction.account.updateMany({
        where: {
          id: source.id,
          balance: source.balance,
          userId: auth.userId,
        },
        data: {
          balance: sourceBalance,
          spent: sourceSpent,
          ...(source.spendingLimit
            ? { percentUsage: sourceSpent.div(source.spendingLimit).times(100) }
            : {}),
        },
      });
      if (debit.count !== 1) {
        return { error: "The sending account changed. Refresh and retry." };
      }
      const credit = await transaction.account.updateMany({
        where: {
          id: internalDestination.id,
          balance: internalDestination.balance,
        },
        data: { balance: destinationBalance },
      });
      if (credit.count !== 1) {
        return { error: "The recipient account changed. Refresh and retry." };
      }

      const ledgerTransaction = await transaction.ledgerTransaction.create({
        data: {
          id: randomUUID(),
          type: LedgerTransactionType.INTERNAL_TRANSFER,
          initiatedByUserId: auth.userId,
          reason: description || "Internal wallet transfer",
          entries: {
            create: [
              {
                accountId: source.id,
                direction: LedgerEntryDirection.DEBIT,
                amount,
              },
              {
                accountId: internalDestination.id,
                direction: LedgerEntryDirection.CREDIT,
                amount,
              },
            ],
          },
        },
        select: { id: true },
      });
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
          status: "APPROVED",
          reviewedAt: new Date(),
          ledgerTransactionId: ledgerTransaction.id,
        },
        select: { id: true, status: true, createdAt: true },
      });
      await createCustomerBalanceNotification(transaction, {
        userId: auth.userId,
        accountId: source.id,
        ledgerTransactionId: ledgerTransaction.id,
        accountNumberLastFour: "",
        currency: source.currency,
        direction: LedgerEntryDirection.DEBIT,
        amount,
        newBalance: sourceBalance,
        reason: description || "Internal wallet transfer",
      });
      await createCustomerBalanceNotification(transaction, {
        userId: internalDestination.userId,
        accountId: internalDestination.id,
        ledgerTransactionId: ledgerTransaction.id,
        accountNumberLastFour: "",
        currency: internalDestination.currency,
        direction: LedgerEntryDirection.CREDIT,
        amount,
        newBalance: destinationBalance,
        reason: description || "Internal wallet transfer",
      });

      return {
        requestId: movement.id,
        status: movement.status,
        createdAt: movement.createdAt.toISOString(),
        peerToPeer: true,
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
