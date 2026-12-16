import {
  AdminAuditAction,
  MoneyMovementStatus,
  type Prisma,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/accounts/[accountId]/mode">,
) {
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

  const { accountId } = await context.params;
  if (!uuidPattern.test(accountId)) {
    return Response.json({ error: "Invalid account ID." }, { status: 400 });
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

  if (
    !isRecord(body) ||
    typeof body.isDemo !== "boolean" ||
    typeof body.reason !== "string" ||
    body.reason.trim().length < 8 ||
    body.reason.trim().length > 500
  ) {
    return Response.json(
      { error: "Provide a mode and a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const isDemo = body.isDemo;
  const reason = body.reason.trim();
  const result = await prisma.$transaction(async (transaction) => {
    const lockedAccounts = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id
      FROM accounts
      WHERE id = ${accountId}::uuid
      FOR UPDATE
    `;
    if (lockedAccounts.length === 0) {
      return "NOT_FOUND" as const;
    }

    const current = await transaction.account.findUnique({
      where: { id: accountId },
      select: {
        userId: true,
        balance: true,
        isDemo: true,
        transferAccess: true,
      },
    });
    if (!current) {
      return "NOT_FOUND" as const;
    }
    if (current.isDemo === isDemo) {
      return "UNCHANGED" as const;
    }
    if (!current.balance.isZero()) {
      return "ACCOUNT_HAS_BALANCE" as const;
    }

    const pendingMovement = await transaction.moneyMovementRequest.findFirst({
      where: {
        status: MoneyMovementStatus.PENDING,
        OR: [{ accountId }, { destinationAccountId: accountId }],
      },
      select: { id: true },
    });
    if (pendingMovement) {
      return "PENDING_MOVEMENT" as const;
    }

    const updated = await transaction.account.updateMany({
      where: {
        id: accountId,
        balance: current.balance,
        isDemo: current.isDemo,
        transferAccess: current.transferAccess,
      },
      data: { isDemo, transferAccess: false },
    });
    if (updated.count !== 1) {
      throw new Error(
        "The account changed during the mode update. Refresh and retry.",
      );
    }

    const auditEntries: Prisma.AdminAuditLogCreateManyInput[] = [
      {
        actorUserId,
        accountId,
        userId: current.userId,
        action: AdminAuditAction.ACCOUNT_DEMO_MODE_CHANGED,
        previousValue: current.isDemo ? "DEMO" : "LIVE",
        newValue: isDemo ? "DEMO" : "LIVE",
        changedFields: "isDemo",
        reason,
      },
    ];
    if (current.transferAccess) {
      auditEntries.push({
        actorUserId,
        accountId,
        userId: current.userId,
        action: AdminAuditAction.TRANSFER_ACCESS_CHANGED,
        previousValue: "ENABLED",
        newValue: "DISABLED",
        changedFields: "transferAccess",
        reason,
      });
    }

    await transaction.adminAuditLog.createMany({ data: auditEntries });
    return "UPDATED" as const;
  });

  if (result === "NOT_FOUND") {
    return Response.json({ error: "Account not found." }, { status: 404 });
  }
  if (result === "ACCOUNT_HAS_BALANCE") {
    return Response.json(
      { error: "The account must have a zero balance before its mode can change." },
      { status: 409 },
    );
  }
  if (result === "PENDING_MOVEMENT") {
    return Response.json(
      { error: "Resolve pending account movements before changing its mode." },
      { status: 409 },
    );
  }

  return Response.json(
    { success: true, changed: result === "UPDATED" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
