import {
  AdminAuditAction,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
} from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const maximumBalance = new Prisma.Decimal("99999999999999999.99");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOpeningBalance(value: unknown): Prisma.Decimal | null {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(value)
  ) {
    return null;
  }

  const amount = new Prisma.Decimal(value);
  return amount.gte(0) && amount.lte(maximumBalance) ? amount : null;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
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
    return Response.json({ error: "Invalid branch details." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const currency =
    typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "";
  const openingBalance = parseOpeningBalance(body.openingBalance);
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (
    name.length < 2 ||
    name.length > 100 ||
    !/^[A-Z]{3}$/.test(currency) ||
    !openingBalance ||
    reason.length < 8 ||
    reason.length > 350
  ) {
    return Response.json(
      { error: "Provide a branch name, 3-letter currency, opening cash balance, and reason of 8 to 350 characters." },
      { status: 400 },
    );
  }

  try {
    const branch = await prisma.$transaction(async (transaction) => {
      const createdBranch = await transaction.branchCashAccount.create({
        data: {
          name,
          currency,
          balance: openingBalance,
        },
        select: { id: true, name: true, currency: true, balance: true },
      });

      if (openingBalance.gt(0)) {
        await transaction.ledgerTransaction.create({
          data: {
            id: randomUUID(),
            type: LedgerTransactionType.BRANCH_OPENING_BALANCE,
            adminActorUserId: actorUserId,
            reason,
            entries: {
              create: {
                branchCashAccountId: createdBranch.id,
                direction: LedgerEntryDirection.DEBIT,
                amount: openingBalance,
              },
            },
          },
        });
      }

      await transaction.adminAuditLog.create({
        data: {
          actorUserId,
          action: AdminAuditAction.BRANCH_COUNTER_TRANSACTION,
          previousValue: "0.00",
          newValue: openingBalance.toString(),
          changedFields: "branchCashAccount",
          reason: `Created ${name}: ${reason}`,
        },
      });

      return createdBranch;
    });

    return Response.json(
      {
        branch: {
          ...branch,
          currency: branch.currency.trim(),
          balance: branch.balance.toString(),
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "A branch cash account with this name already exists." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2021" || error.code === "P2022")
    ) {
      return Response.json(
        {
          error:
            "Funding database tables are not installed. Apply pending migrations with npm run db:migrate:deploy.",
        },
        { status: 503 },
      );
    }
    throw error;
  }
}
