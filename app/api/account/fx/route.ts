import { createHash } from "node:crypto";
import {
  AccountStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import {
  currencyMinorUnits,
  isSupportedCurrency,
  supportedCurrencies,
} from "@/lib/currencies";
import { fetchFxReferenceRates } from "@/lib/fx-rates";
import { prisma } from "@/lib/prisma";

const maximumAmount = new Prisma.Decimal("99999999999999999.99");
const payoutRateFactor = new Prisma.Decimal("0.98");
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

function parsePositiveDecimal(value: unknown): Prisma.Decimal | null {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,15})(?:\.\d{1,12})?$/.test(value)
  ) {
    return null;
  }
  const parsed = new Prisma.Decimal(value);
  return parsed.gt(0) ? parsed : null;
}

function serializeConversion(conversion: {
  id: string;
  sourceCurrency: string;
  destinationCurrency: string;
  sourceAmount: Prisma.Decimal;
  destinationAmount: Prisma.Decimal;
  marketRate: Prisma.Decimal;
  appliedRate: Prisma.Decimal;
  spreadAmount: Prisma.Decimal;
  marketDate: Date;
}) {
  return {
    id: conversion.id,
    sourceCurrency: conversion.sourceCurrency.trim(),
    destinationCurrency: conversion.destinationCurrency.trim(),
    sourceAmount: conversion.sourceAmount.toString(),
    destinationAmount: conversion.destinationAmount.toString(),
    marketRate: conversion.marketRate.toString(),
    appliedRate: conversion.appliedRate.toString(),
    spreadAmount: conversion.spreadAmount.toString(),
    marketDate: conversion.marketDate.toISOString().slice(0, 10),
  };
}

function errorDetails(error: unknown) {
  if (!(error instanceof Error)) return { errorName: "UnknownError" };
  return {
    errorName: error.name,
    errorCode:
      "code" in error && typeof error.code === "string" ? error.code : undefined,
  };
}

async function loadReferenceRates() {
  try {
    return await fetchFxReferenceRates();
  } catch (error) {
    console.error("Could not retrieve FX reference rates.", errorDetails(error));
    return null;
  }
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const rates = await loadReferenceRates();
  if (!rates) {
    return Response.json(
      { error: "Currency reference rates are temporarily unavailable." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const [accounts, wallets] = await prisma.$transaction([
      prisma.account.findMany({
        where: {
          userId: auth.userId,
          status: AccountStatus.ACTIVE,
          verificationStatus: VerificationStatus.VERIFIED,
          transferAccess: true,
          transferSuspended: false,
          isDemo: false,
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          accountType: true,
          accountNumber: true,
          currency: true,
          balance: true,
        },
      }),
      prisma.currencyWallet.findMany({
        where: { userId: auth.userId },
        orderBy: { currency: "asc" },
        select: { id: true, currency: true, balance: true },
      }),
    ]);

    return Response.json(
      {
        referenceRates: rates,
        accounts: accounts.map((account) => ({
          id: account.id,
          accountType: account.accountType,
          accountNumberLastFour: account.accountNumber.slice(-4),
          currency: account.currency.trim(),
          balance: account.balance.toString(),
        })),
        wallets: wallets.map((wallet) => ({
          id: wallet.id,
          currency: wallet.currency.trim(),
          balance: wallet.balance.toString(),
        })),
        supportedCurrencies,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Could not load FX wallets and eligible accounts.", errorDetails(error));
    return Response.json(
      { error: "Currency exchange details could not be loaded." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const sourceType = body?.sourceType;
  const sourceId = body ? readString(body, "sourceId", 36) : null;
  const destinationAccountValue = body?.destinationAccountId;
  const destinationAccountId =
    destinationAccountValue === undefined || destinationAccountValue === null
      ? null
      : typeof destinationAccountValue === "string"
        ? destinationAccountValue
        : "invalid";
  const targetCurrency = body ? readString(body, "targetCurrency", 3)?.toUpperCase() : null;
  const amount = body ? parseAmount(body.amount) : null;
  const idempotencyKey = body ? readString(body, "idempotencyKey", 36) : null;
  const expectedMarketDate = body ? readString(body, "expectedMarketDate", 10) : null;
  const expectedSourceRate = body ? parsePositiveDecimal(body.expectedSourceRate) : null;
  const expectedDestinationRate = body
    ? parsePositiveDecimal(body.expectedDestinationRate)
    : null;

  if (
    (sourceType !== "account" && sourceType !== "wallet") ||
    !sourceId ||
    !uuidPattern.test(sourceId) ||
    (destinationAccountId !== null &&
      (!destinationAccountId || !uuidPattern.test(destinationAccountId))) ||
    !targetCurrency ||
    !isSupportedCurrency(targetCurrency) ||
    !amount ||
    !idempotencyKey ||
    !uuidPattern.test(idempotencyKey) ||
    !expectedMarketDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(expectedMarketDate) ||
    !expectedSourceRate ||
    !expectedDestinationRate
  ) {
    return Response.json(
      { error: "Provide valid source, destination currency, amount, and quote details." },
      { status: 400 },
    );
  }

  const rates = await loadReferenceRates();
  if (!rates) {
    return Response.json(
      { error: "Currency reference rates are unavailable. No conversion was recorded." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        sourceType,
        sourceId,
        amount: amount.toString(),
        targetCurrency,
        destinationAccountId,
      }),
    )
    .digest("hex");

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const lockedUser = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id
        FROM users
        WHERE id = ${auth.userId}::uuid
        FOR UPDATE
      `;
      if (lockedUser.length === 0) return { kind: "PROFILE_NOT_FOUND" } as const;

      const previousConversion = await transaction.fxConversion.findUnique({
        where: { idempotencyKey },
      });
      if (previousConversion) {
        if (
          previousConversion.userId === auth.userId &&
          previousConversion.requestHash === requestHash
        ) {
          return {
            kind: "ALREADY_COMPLETED",
            conversion: serializeConversion(previousConversion),
          } as const;
        }
        return { kind: "IDEMPOTENCY_CONFLICT" } as const;
      }

      let sourceCurrency: string;
      let sourceBalance: Prisma.Decimal;
      let sourceAccount:
        | {
            id: string;
            balance: Prisma.Decimal;
          }
        | null = null;
      let sourceWallet:
        | {
            id: string;
            balance: Prisma.Decimal;
          }
        | null = null;

      if (sourceType === "account") {
        await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id::text AS id
          FROM accounts
          WHERE id = ${sourceId}::uuid AND user_id = ${auth.userId}::uuid
          FOR UPDATE
        `;
        const account = await transaction.account.findFirst({
          where: { id: sourceId, userId: auth.userId },
          select: {
            id: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            transferAccess: true,
            transferSuspended: true,
            isDemo: true,
          },
        });
        if (!account) return { kind: "SOURCE_NOT_FOUND" } as const;
        if (
          account.status !== AccountStatus.ACTIVE ||
          account.verificationStatus !== VerificationStatus.VERIFIED ||
          !account.transferAccess ||
          account.transferSuspended ||
          account.isDemo
        ) {
          return { kind: "SOURCE_NOT_ELIGIBLE" } as const;
        }
        sourceAccount = { id: account.id, balance: account.balance };
        sourceCurrency = account.currency.trim().toUpperCase();
        sourceBalance = account.balance;
      } else {
        await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id::text AS id
          FROM currency_wallets
          WHERE id = ${sourceId}::uuid AND user_id = ${auth.userId}::uuid
          FOR UPDATE
        `;
        const wallet = await transaction.currencyWallet.findFirst({
          where: { id: sourceId, userId: auth.userId },
          select: { id: true, currency: true, balance: true },
        });
        if (!wallet) return { kind: "SOURCE_NOT_FOUND" } as const;
        sourceWallet = { id: wallet.id, balance: wallet.balance };
        sourceCurrency = wallet.currency.trim().toUpperCase();
        sourceBalance = wallet.balance;
      }

      if (!isSupportedCurrency(sourceCurrency)) {
        return { kind: "SOURCE_NOT_ELIGIBLE" } as const;
      }
      if (sourceCurrency === targetCurrency) {
        return { kind: "SAME_CURRENCY" } as const;
      }
      if (amount.decimalPlaces() > currencyMinorUnits(sourceCurrency)) {
        return { kind: "INVALID_SOURCE_PRECISION" } as const;
      }
      if (amount.gt(sourceBalance)) return { kind: "INSUFFICIENT_FUNDS" } as const;

      const sourceUsdRate = new Prisma.Decimal(rates.usdRates[sourceCurrency]);
      const destinationUsdRate = new Prisma.Decimal(rates.usdRates[targetCurrency]);
      const quoteMatches =
        expectedMarketDate === rates.asOf &&
        expectedSourceRate.eq(sourceUsdRate) &&
        expectedDestinationRate.eq(destinationUsdRate);
      if (!quoteMatches) return { kind: "QUOTE_UPDATED" } as const;

      let destinationAccount:
        | {
            id: string;
            balance: Prisma.Decimal;
          }
        | null = null;
      if (destinationAccountId) {
        await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id::text AS id
          FROM accounts
          WHERE id = ${destinationAccountId}::uuid AND user_id = ${auth.userId}::uuid
          FOR UPDATE
        `;
        const account = await transaction.account.findFirst({
          where: { id: destinationAccountId, userId: auth.userId },
          select: {
            id: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            transferAccess: true,
            transferSuspended: true,
            isDemo: true,
          },
        });
        if (!account) return { kind: "DESTINATION_NOT_FOUND" } as const;
        if (
          account.currency.trim().toUpperCase() !== targetCurrency ||
          account.status !== AccountStatus.ACTIVE ||
          account.verificationStatus !== VerificationStatus.VERIFIED ||
          !account.transferAccess ||
          account.transferSuspended ||
          account.isDemo
        ) {
          return { kind: "DESTINATION_NOT_ELIGIBLE" } as const;
        }
        destinationAccount = { id: account.id, balance: account.balance };
      }

      const marketRate = destinationUsdRate.div(sourceUsdRate).toDecimalPlaces(12);
      const appliedRate = marketRate.mul(payoutRateFactor).toDecimalPlaces(12);
      const destinationMinorUnits = currencyMinorUnits(targetCurrency);
      const destinationAmount = amount
        .mul(appliedRate)
        .toDecimalPlaces(destinationMinorUnits);
      const marketEquivalent = amount
        .mul(marketRate)
        .toDecimalPlaces(destinationMinorUnits);
      const spreadAmount = marketEquivalent
        .minus(destinationAmount)
        .toDecimalPlaces(destinationMinorUnits);

      if (
        destinationAmount.lte(0) ||
        destinationAmount.gt(maximumAmount) ||
        spreadAmount.lt(0)
      ) {
        return { kind: "AMOUNT_OUT_OF_RANGE" } as const;
      }
      if (
        destinationAccount &&
        destinationAccount.balance.plus(destinationAmount).gt(maximumAmount)
      ) {
        return { kind: "DESTINATION_LIMIT" } as const;
      }

      const destinationWallet = destinationAccount
        ? null
        : await transaction.currencyWallet.upsert({
            where: {
              userId_currency: {
                userId: auth.userId,
                currency: targetCurrency,
              },
            },
            create: {
              userId: auth.userId,
              currency: targetCurrency,
              balance: "0",
            },
            update: {},
            select: { id: true, balance: true },
          });
      if (
        destinationWallet &&
        destinationWallet.balance.plus(destinationAmount).gt(maximumAmount)
      ) {
        return { kind: "DESTINATION_LIMIT" } as const;
      }

      const transactionReason =
        `Currency conversion ${amount.toFixed(currencyMinorUnits(sourceCurrency))} ${sourceCurrency} to ` +
        `${destinationAmount.toFixed(destinationMinorUnits)} ${targetCurrency}; ` +
        `market rate ${marketRate.toFixed(12)}, applied rate ${appliedRate.toFixed(12)} ` +
        `(2% payout spread, reference ${rates.asOf}).`;
      const ledgerTransaction = await transaction.ledgerTransaction.create({
        data: {
          type: LedgerTransactionType.CURRENCY_CONVERSION,
          initiatedByUserId: auth.userId,
          reason: transactionReason,
        },
        select: { id: true },
      });

      if (sourceAccount) {
        await transaction.account.update({
          where: { id: sourceAccount.id },
          data: { balance: sourceBalance.minus(amount) },
        });
        await transaction.ledgerEntry.create({
          data: {
            transactionId: ledgerTransaction.id,
            accountId: sourceAccount.id,
            direction: LedgerEntryDirection.DEBIT,
            amount,
          },
        });
      } else if (sourceWallet) {
        await transaction.currencyWallet.update({
          where: { id: sourceWallet.id },
          data: { balance: sourceBalance.minus(amount) },
        });
        await transaction.currencyWalletEntry.create({
          data: {
            transactionId: ledgerTransaction.id,
            walletId: sourceWallet.id,
            direction: LedgerEntryDirection.DEBIT,
            amount,
          },
        });
      }

      if (destinationAccount) {
        await transaction.account.update({
          where: { id: destinationAccount.id },
          data: { balance: destinationAccount.balance.plus(destinationAmount) },
        });
        await transaction.ledgerEntry.create({
          data: {
            transactionId: ledgerTransaction.id,
            accountId: destinationAccount.id,
            direction: LedgerEntryDirection.CREDIT,
            amount: destinationAmount,
          },
        });
      } else if (destinationWallet) {
        await transaction.currencyWallet.update({
          where: { id: destinationWallet.id },
          data: { balance: destinationWallet.balance.plus(destinationAmount) },
        });
        await transaction.currencyWalletEntry.create({
          data: {
            transactionId: ledgerTransaction.id,
            walletId: destinationWallet.id,
            direction: LedgerEntryDirection.CREDIT,
            amount: destinationAmount,
          },
        });
      }

      const conversion = await transaction.fxConversion.create({
        data: {
          ledgerTransactionId: ledgerTransaction.id,
          userId: auth.userId,
          idempotencyKey,
          requestHash,
          sourceCurrency,
          destinationCurrency: targetCurrency,
          sourceAmount: amount,
          destinationAmount,
          marketRate,
          appliedRate,
          spreadAmount,
          marketDate: new Date(`${rates.asOf}T00:00:00.000Z`),
        },
      });

      return {
        kind: "CREATED",
        conversion: serializeConversion(conversion),
      } as const;
    });

    switch (result.kind) {
      case "PROFILE_NOT_FOUND":
        return Response.json({ error: "Your profile is not available." }, { status: 404 });
      case "SOURCE_NOT_FOUND":
        return Response.json({ error: "The selected source is not available." }, { status: 404 });
      case "SOURCE_NOT_ELIGIBLE":
        return Response.json(
          { error: "The selected source must be an active, verified live account or your FX wallet." },
          { status: 403 },
        );
      case "DESTINATION_NOT_FOUND":
        return Response.json({ error: "The selected destination is not available." }, { status: 404 });
      case "DESTINATION_NOT_ELIGIBLE":
        return Response.json(
          { error: "Choose an eligible active, verified live account in the destination currency." },
          { status: 403 },
        );
      case "SAME_CURRENCY":
        return Response.json({ error: "Choose a different destination currency." }, { status: 400 });
      case "INVALID_SOURCE_PRECISION":
        return Response.json(
          { error: "Yen amounts must be whole numbers." },
          { status: 400 },
        );
      case "INSUFFICIENT_FUNDS":
        return Response.json({ error: "The source balance is not sufficient for this conversion." }, { status: 409 });
      case "QUOTE_UPDATED":
        return Response.json(
          {
            code: "QUOTE_UPDATED",
            error: "Reference rates have changed. Review the refreshed quote before converting.",
            referenceRates: rates,
          },
          { status: 409, headers: { "Cache-Control": "no-store" } },
        );
      case "AMOUNT_OUT_OF_RANGE":
      case "DESTINATION_LIMIT":
        return Response.json(
          { error: "The converted amount would exceed the supported balance limit." },
          { status: 400 },
        );
      case "IDEMPOTENCY_CONFLICT":
        return Response.json(
          { error: "This conversion request identifier was already used for different details." },
          { status: 409 },
        );
      case "ALREADY_COMPLETED":
        return Response.json({ conversion: result.conversion }, { status: 200 });
      case "CREATED":
        return Response.json(
          { conversion: result.conversion },
          { status: 201, headers: { "Cache-Control": "no-store" } },
        );
    }
  } catch (error) {
    console.error("Could not record FX conversion.", errorDetails(error));
    return Response.json(
      { error: "The currency conversion could not be recorded. No successful confirmation was received." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
