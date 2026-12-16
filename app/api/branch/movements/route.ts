import { randomUUID } from "node:crypto";
import {
  AccountStatus,
  MoneyMovementType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import {
  authorizeBranchStaffRequest,
} from "@/lib/branch/staff-auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { readJsonObject, readString } from "@/lib/dashboard/request";
import { currencyMinorUnits } from "@/lib/currencies";
import { prisma } from "@/lib/prisma";

const maximumAmount = new Prisma.Decimal("99999999999999999.99");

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

export async function GET(request: Request) {
  const auth = await authorizeBranchStaffRequest(request);
  if ("response" in auth) return auth.response;

  try {
    const [branch, requests] = await Promise.all([
      prisma.branchCashAccount.findUnique({
        where: { id: auth.branchCashAccountId },
        select: { id: true, name: true, currency: true, balance: true },
      }),
      prisma.moneyMovementRequest.findMany({
        where: {
          branchCashAccountId: auth.branchCashAccountId,
          branchStaffUserId: auth.userId,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          status: true,
          amount: true,
          currency: true,
          reason: true,
          createdAt: true,
          reviewedAt: true,
          reviewReason: true,
          account: {
            select: {
              accountNumber: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
    ]);

    if (!branch) {
      return Response.json(
        { error: "The assigned branch is unavailable." },
        { status: 409 },
      );
    }

    return Response.json(
      {
        branch: {
          ...branch,
          currency: branch.currency.trim(),
          balance: branch.balance.toString(),
        },
        requests: requests.map((movement) => ({
          id: movement.id,
          type: movement.type,
          status: movement.status,
          amount: movement.amount.toString(),
          currency: movement.currency.trim(),
          reason: movement.reason,
          createdAt: movement.createdAt.toISOString(),
          reviewedAt: movement.reviewedAt?.toISOString() ?? null,
          reviewReason: movement.reviewReason,
          customerName: `${movement.account.user.firstName} ${movement.account.user.lastName}`,
          accountNumberLastFour: movement.account.accountNumber.slice(-4),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}

export async function POST(request: Request) {
  const auth = await authorizeBranchStaffRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const accountNumber = body ? readString(body, "accountNumber", 34, 8) : null;
  const direction = body?.direction;
  const amount = body ? parseAmount(body.amount) : null;
  const description =
    body && typeof body.description === "string"
      ? body.description.trim()
      : "";

  if (
    !accountNumber ||
    (direction !== "DEPOSIT" && direction !== "WITHDRAWAL") ||
    !amount ||
    description.length > 500
  ) {
    return Response.json(
      { error: "Provide a valid account number, transaction type, and amount." },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const [account, branch] = await Promise.all([
        transaction.account.findUnique({
          where: { accountNumber },
          select: {
            id: true,
            balance: true,
            currency: true,
            isDemo: true,
            status: true,
            verificationStatus: true,
            transferSuspended: true,
          },
        }),
        transaction.branchCashAccount.findUnique({
          where: { id: auth.branchCashAccountId },
          select: { id: true, currency: true, balance: true },
        }),
      ]);

      if (
        !account ||
        account.isDemo ||
        account.status !== AccountStatus.ACTIVE ||
        account.verificationStatus !== VerificationStatus.VERIFIED ||
        (direction === "WITHDRAWAL" && account.transferSuspended)
      ) {
        return { error: "Only eligible active, verified non-demo accounts can be processed." };
      }
      if (!branch) {
        return { error: "The assigned branch cash account is unavailable." };
      }
      if (account.currency.trim() !== branch.currency.trim()) {
        return { error: "The customer and branch accounts must use the same currency." };
      }
      if (amount.decimalPlaces() > currencyMinorUnits(account.currency.trim())) {
        return { error: "Yen amounts must be whole numbers." };
      }
      if (direction === "WITHDRAWAL" && account.balance.lt(amount)) {
        return { error: "The customer account has insufficient funds." };
      }
      if (direction === "DEPOSIT" && branch.balance.lt(amount)) {
        return { error: "The branch cash account has insufficient funds." };
      }

      const movement = await transaction.moneyMovementRequest.create({
        data: {
          id: randomUUID(),
          type:
            direction === "DEPOSIT"
              ? MoneyMovementType.COUNTER_DEPOSIT
              : MoneyMovementType.COUNTER_WITHDRAWAL,
          accountId: account.id,
          branchCashAccountId: branch.id,
          branchStaffUserId: auth.userId,
          amount,
          currency: account.currency,
          reason:
            description ||
            `Branch counter ${direction.toLowerCase()} request`,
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
