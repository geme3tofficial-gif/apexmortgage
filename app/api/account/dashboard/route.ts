import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

export async function GET() {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
  }

  const [user, security, transactions] = await prisma.$transaction([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        accounts: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            accountNumber: true,
            accountType: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            transferAccess: true,
            isDemo: true,
          },
        },
      },
    }),
    prisma.userSecurity.findUnique({
      where: { userId },
      select: { lockedAt: true, lockReason: true },
    }),
    prisma.ledgerTransaction.findMany({
      where: { entries: { some: { account: { userId } } } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        type: true,
        reason: true,
        createdAt: true,
        entries: {
          where: { account: { userId } },
          select: {
            direction: true,
            amount: true,
            account: {
              select: { accountNumber: true, currency: true },
            },
          },
        },
      },
    }),
  ]);

  if (!user) {
    return Response.json(
      { error: "The signed-in user profile is not available." },
      { status: 404 },
    );
  }

  return Response.json(
    {
      user,
      security: {
        locked: Boolean(security?.lockedAt),
        lockReason: security?.lockReason ?? null,
      },
      demoActionsEnabled:
        isDemoModeEnabled() && user.accounts.some((account) => account.isDemo),
      accounts: user.accounts.map(
        ({
          accountNumber,
          balance,
          id,
          accountType,
          currency,
          status,
          verificationStatus,
          transferAccess,
          isDemo,
        }) => ({
          id,
          accountNumberLastFour: accountNumber.slice(-4),
          accountType,
          currency,
          balance: balance.toString(),
          status,
          verificationStatus,
          transferAccess,
          isDemo,
        }),
      ),
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        reason: transaction.reason,
        createdAt: transaction.createdAt.toISOString(),
        entries: transaction.entries.map((entry) => ({
          direction: entry.direction,
          amount: entry.amount.toString(),
          currency: entry.account.currency,
          accountNumberLastFour: entry.account.accountNumber.slice(-4),
        })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
