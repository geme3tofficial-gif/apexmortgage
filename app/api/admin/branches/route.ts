import {
  AdminAuditAction,
  LedgerEntryDirection,
  LedgerTransactionType,
  Prisma,
} from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { currencyMinorUnits } from "@/lib/currencies";
import { prisma } from "@/lib/prisma";

const maximumBalance = new Prisma.Decimal("99999999999999999.99");
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOpeningBalance(value: unknown, currency: string): Prisma.Decimal | null {
  const amountPattern =
    currencyMinorUnits(currency) === 0
      ? /^(?:0|[1-9]\d{0,16})(?:\.0{1,2})?$/
      : /^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/;
  if (
    typeof value !== "string" ||
    !amountPattern.test(value)
  ) {
    return null;
  }

  const amount = new Prisma.Decimal(value);
  return amount.gte(0) && amount.lte(maximumBalance) ? amount : null;
}

function isSchemaNotReady(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function schemaNotReadyResponse() {
  return Response.json(
    {
      error:
        "Branch management tables are not installed. Apply pending migrations with npm run db:migrate:deploy.",
    },
    { status: 503 },
  );
}

async function getAdminActorId() {
  const actorUserId = await getAuthenticatedUserId();
  if (!actorUserId) return null;

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });
  return adminRole?.userId ?? null;
}

export async function GET() {
  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  try {
    const branches = await prisma.branchCashAccount.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        currency: true,
        balance: true,
        isActive: true,
        createdAt: true,
        _count: { select: { ledgerEntries: true } },
      },
    });

    return Response.json(
      {
        branches: branches.map(({ _count, ...branch }) => ({
          ...branch,
          currency: branch.currency.trim(),
          balance: branch.balance.toString(),
          hasLedgerActivity: _count.ledgerEntries > 0,
          createdAt: branch.createdAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isSchemaNotReady(error)) return schemaNotReadyResponse();
    throw error;
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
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
  const openingBalance = parseOpeningBalance(body.openingBalance, currency);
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
          branchCashAccountId: createdBranch.id,
          action: AdminAuditAction.BRANCH_MANAGEMENT,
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

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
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
  if (!isRecord(body) || typeof body.id !== "string" || !uuidPattern.test(body.id)) {
    return Response.json({ error: "Select a valid branch." }, { status: 400 });
  }
  const branchId = body.id;

  const nameProvided = body.name !== undefined;
  const currencyProvided = body.currency !== undefined;
  const restore = body.isActive === true;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const currency =
    typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "";
  const reason =
    typeof body.reason === "string" ? body.reason.trim() : "";

  if (
    (nameProvided && (name.length < 2 || name.length > 100)) ||
    (currencyProvided && !/^[A-Z]{3}$/.test(currency)) ||
    (body.isActive !== undefined && body.isActive !== true) ||
    (!nameProvided && !currencyProvided && !restore) ||
    ((nameProvided || currencyProvided) &&
      (reason.length < 8 || reason.length > 350))
  ) {
    return Response.json(
      { error: "Provide valid branch details and an update reason of 8 to 350 characters." },
      { status: 400 },
    );
  }

  try {
    const branch = await prisma.$transaction(async (transaction) => {
      const current = await transaction.branchCashAccount.findUnique({
        where: { id: branchId },
        select: {
          id: true,
          name: true,
          currency: true,
          balance: true,
          isActive: true,
          _count: { select: { ledgerEntries: true } },
        },
      });
      if (!current) return { error: "The selected branch was not found.", status: 404 };

      const nextName = nameProvided ? name : current.name;
      const nextCurrency = currencyProvided ? currency : current.currency.trim();
      if (
        nextCurrency !== current.currency.trim() &&
        (!current.balance.isZero() || current._count.ledgerEntries > 0)
      ) {
        return {
          error: "A branch currency can only change when its balance is zero and it has no ledger history.",
          status: 409,
        };
      }

      const changedFields = [
        ...(nameProvided && nextName !== current.name ? ["name"] : []),
        ...(currencyProvided && nextCurrency !== current.currency.trim()
          ? ["currency"]
          : []),
        ...(restore && !current.isActive ? ["isActive"] : []),
      ];
      if (changedFields.length === 0) {
        return {
          branch: {
            id: current.id,
            name: current.name,
            currency: current.currency.trim(),
            balance: current.balance.toString(),
            isActive: current.isActive,
          },
        };
      }

      const updated = await transaction.branchCashAccount.update({
        where: { id: current.id },
        data: {
          ...(nameProvided ? { name: nextName } : {}),
          ...(currencyProvided ? { currency: nextCurrency } : {}),
          ...(restore ? { isActive: true } : {}),
        },
        select: {
          id: true,
          name: true,
          currency: true,
          balance: true,
          isActive: true,
        },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorUserId,
          branchCashAccountId: current.id,
          action: AdminAuditAction.BRANCH_MANAGEMENT,
          previousValue: current.balance.toString(),
          newValue: updated.balance.toString(),
          changedFields: changedFields.join(","),
          reason: reason || `Reactivated branch ${current.name}.`,
        },
      });
      return {
        branch: { ...updated, currency: updated.currency.trim(), balance: updated.balance.toString() },
      };
    });

    if ("error" in branch) {
      return Response.json({ error: branch.error }, { status: branch.status });
    }
    return Response.json(
      branch,
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "A branch with this name already exists." },
        { status: 409 },
      );
    }
    if (isSchemaNotReady(error)) return schemaNotReadyResponse();
    throw error;
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }
  const branchId = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(branchId)) {
    return Response.json({ error: "Select a valid branch." }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const branch = await transaction.branchCashAccount.findUnique({
        where: { id: branchId },
        select: {
          id: true,
          name: true,
          balance: true,
          isActive: true,
        },
      });
      if (!branch) return { error: "The selected branch was not found.", status: 404 };
      if (!branch.isActive) return { branchId: branch.id, isActive: false };
      if (!branch.balance.isZero()) {
        return {
          error: "Move all cash out of the branch before archiving it.",
          status: 409,
        };
      }

      const pendingRequests = await transaction.moneyMovementRequest.count({
        where: { branchCashAccountId: branch.id, status: "PENDING" },
      });
      if (pendingRequests > 0) {
        return {
          error: "Resolve pending staff requests before archiving this branch.",
          status: 409,
        };
      }

      const update = await transaction.branchCashAccount.updateMany({
        where: { id: branch.id, isActive: true, balance: branch.balance },
        data: { isActive: false },
      });
      if (update.count !== 1) {
        return {
          error: "The branch changed while it was being archived. Refresh and retry.",
          status: 409,
        };
      }
      await transaction.adminAuditLog.create({
        data: {
          actorUserId,
          branchCashAccountId: branch.id,
          action: AdminAuditAction.BRANCH_MANAGEMENT,
          previousValue: branch.balance.toString(),
          newValue: branch.balance.toString(),
          changedFields: "isActive",
          reason: `Archived branch ${branch.name}.`,
        },
      });
      return { branchId: branch.id, isActive: false };
    });

    if ("error" in result) {
      return Response.json({ error: result.error }, { status: result.status });
    }
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isSchemaNotReady(error)) return schemaNotReadyResponse();
    throw error;
  }
}
