import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

export async function GET() {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
  }

  const firstMonth = new Date();
  firstMonth.setUTCDate(1);
  firstMonth.setUTCHours(0, 0, 0, 0);
  firstMonth.setUTCMonth(firstMonth.getUTCMonth() - 5);

  const [user, security, transactions, spendingRows] = await prisma.$transaction([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        loginId: true,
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
            spendingLimit: true,
            rewardPoints: true,
            homeLoanBalance: true,
            cashCardBalance: true,
            autoLoanBalance: true,
            spent: true,
            percentUsage: true,
            status: true,
            verificationStatus: true,
            transferAccess: true,
            transferSuspended: true,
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
    prisma.$queryRaw<Array<{ month: Date; currency: string; amount: string }>>`
      SELECT date_trunc('month', entries.created_at) AS month,
             accounts.currency AS currency,
             SUM(entries.amount)::text AS amount
      FROM ledger_entries AS entries
      INNER JOIN accounts ON accounts.id = entries.account_id
      WHERE accounts.user_id = ${userId}::uuid
        AND entries.direction = 'DEBIT'
        AND entries.created_at >= ${firstMonth}
      GROUP BY date_trunc('month', entries.created_at), accounts.currency
      ORDER BY month ASC
    `,
  ]);

  if (!user) {
    return Response.json(
      { error: "The signed-in user profile is not available." },
      { status: 404 },
    );
  }

  return Response.json(
    {
      user: {
        loginId: user.loginId,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      security: {
        locked: Boolean(security?.lockedAt),
        lockReason: security?.lockReason ?? null,
      },
      demoActionsEnabled:
        isDemoModeEnabled() &&
        user.accounts.some(
          (account) =>
            account.isDemo &&
            account.status === "ACTIVE" &&
            account.verificationStatus === "VERIFIED" &&
            account.transferAccess,
        ),
      accounts: user.accounts.map(
        ({
          accountNumber,
          balance,
          spendingLimit,
          rewardPoints,
          homeLoanBalance,
          cashCardBalance,
          autoLoanBalance,
          spent,
          percentUsage,
          id,
          accountType,
          currency,
          status,
          verificationStatus,
          transferAccess,
          transferSuspended,
          isDemo,
        }) => ({
          id,
          accountNumberLastFour: accountNumber.slice(-4),
          accountType,
          currency,
          balance: balance.toString(),
          spendingLimit: spendingLimit?.toString() ?? null,
          rewardPoints: rewardPoints.toString(),
          homeLoanBalance: homeLoanBalance.toString(),
          cashCardBalance: cashCardBalance.toString(),
          autoLoanBalance: autoLoanBalance.toString(),
          spent: spent.toString(),
          percentUsage: percentUsage?.toString() ?? null,
          status,
          verificationStatus,
          transferAccess,
          transferSuspended,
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
      spendingByMonth: spendingRows.map((row) => ({
        month: row.month.toISOString(),
        currency: row.currency.trim(),
        amount: row.amount,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
