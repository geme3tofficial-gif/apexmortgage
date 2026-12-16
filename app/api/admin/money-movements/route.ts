import { getAuthenticatedUserId } from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

async function getAdminActorId() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return null;

  const role = await prisma.adminRole.findUnique({
    where: { userId },
    select: { userId: true },
  });
  return role?.userId ?? null;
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
    const requests = await prisma.moneyMovementRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: {
        id: true,
        type: true,
        status: true,
        amount: true,
        currency: true,
        reason: true,
        createdAt: true,
        account: {
          select: {
            accountNumber: true,
            accountType: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        destinationAccount: {
          select: {
            accountNumber: true,
            accountType: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        branchCashAccount: { select: { name: true } },
        branchStaff: { select: { firstName: true, lastName: true, email: true } },
        requestedByUser: { select: { firstName: true, lastName: true } },
      },
    });

    return Response.json(
      {
        requests: requests.map((movement) => ({
          id: movement.id,
          type: movement.type,
          amount: movement.amount.toString(),
          currency: movement.currency.trim(),
          reason: movement.reason,
          createdAt: movement.createdAt.toISOString(),
          customerName: `${movement.account.user.firstName} ${movement.account.user.lastName}`,
          accountType: movement.account.accountType,
          accountNumberLastFour: movement.account.accountNumber.slice(-4),
          destination: movement.destinationAccount
            ? {
                name: `${movement.destinationAccount.user.firstName} ${movement.destinationAccount.user.lastName}`,
                accountType: movement.destinationAccount.accountType,
                accountNumberLastFour:
                  movement.destinationAccount.accountNumber.slice(-4),
              }
            : null,
          branchName: movement.branchCashAccount?.name ?? null,
          staffName: movement.branchStaff
            ? `${movement.branchStaff.firstName} ${movement.branchStaff.lastName}`
            : null,
          staffEmail: movement.branchStaff?.email ?? null,
          requestedByName: movement.requestedByUser
            ? `${movement.requestedByUser.firstName} ${movement.requestedByUser.lastName}`
            : null,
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
