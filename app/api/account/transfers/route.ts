import { randomUUID } from "node:crypto";
import {
  AccountStatus,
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
          : typeof recipientId === "string"
            ? transaction.recipient
                .findFirst({
                  where: {
                    id: recipientId,
                    userId: auth.userId,
                    isActive: true,
                    internalAccountId: { not: null },
                  },
                  select: {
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
                },
                )
                .then((recipient) => recipient?.internalAccount ?? null)
            : Promise.resolve(null);

      const [source, destination] = await Promise.all([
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
      ]);

      if (
        !source ||
        !destination ||
        destination.id === source.id ||
        destination.isDemo ||
        destination.status !== AccountStatus.ACTIVE ||
        destination.verificationStatus !== VerificationStatus.VERIFIED ||
        !destination.transferAccess ||
        destination.transferSuspended ||
        source.currency.trim() !== destination.currency.trim()
      ) {
        return { error: "The source account or recipient is unavailable." };
      }

      if (amount.decimalPlaces() > currencyMinorUnits(source.currency.trim())) {
        return { error: "Yen transfer amounts must be whole numbers." };
      }
      if (source.balance.lt(amount)) {
        return { error: "The source account has insufficient funds." };
      }
      if (destination.balance.add(amount).gt(maximumAmount)) {
        return { error: "The recipient account balance limit would be exceeded." };
      }

      const movement = await transaction.moneyMovementRequest.create({
        data: {
          id: randomUUID(),
          type: MoneyMovementType.WALLET_TRANSFER,
          accountId: source.id,
          destinationAccountId: destination.id,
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
