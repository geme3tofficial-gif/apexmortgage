import { AccountStatus, VerificationStatus } from "@/generated/prisma/client";
import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId },
    select: { userId: true },
  });

  if (!adminRole) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const [total, active, restricted, pending, accounts, recentActivity] =
    await prisma.$transaction([
      prisma.account.count(),
      prisma.account.count({ where: { status: AccountStatus.ACTIVE } }),
      prisma.account.count({ where: { status: AccountStatus.RESTRICTED } }),
      prisma.account.count({
        where: { verificationStatus: VerificationStatus.PENDING },
      }),
      prisma.account.findMany({
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          id: true,
          userId: true,
          accountNumber: true,
          accountType: true,
          status: true,
          verificationStatus: true,
          updatedAt: true,
          user: {
            select: { firstName: true, lastName: true },
          },
        },
      }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          action: true,
          previousValue: true,
          newValue: true,
          createdAt: true,
          account: {
            select: { accountNumber: true },
          },
        },
      }),
    ]);

  return Response.json(
    {
      metrics: { total, active, restricted, pending },
      accounts: accounts.map((account) => ({
        id: account.id,
        userId: account.userId,
        accountNumberLastFour: account.accountNumber.slice(-4),
        accountType: account.accountType,
        status: account.status,
        verificationStatus: account.verificationStatus,
        updatedAt: account.updatedAt.toISOString(),
        user: account.user,
      })),
      recentActivity: recentActivity.map((entry) => ({
        id: entry.id,
        action: entry.action,
        previousValue: entry.previousValue,
        newValue: entry.newValue,
        createdAt: entry.createdAt.toISOString(),
        accountNumberLastFour: entry.account?.accountNumber.slice(-4) ?? "----",
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
