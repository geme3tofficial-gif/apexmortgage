import { unstable_rethrow } from "next/navigation";
import { authorizeDashboardRequest } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

function getErrorDetails(error: unknown) {
  if (!(error instanceof Error)) {
    return { errorName: "UnknownError" };
  }

  return {
    errorName: error.name,
    errorCode:
      "code" in error && typeof error.code === "string" ? error.code : undefined,
  };
}

export async function GET(request: Request) {
  try {
    const auth = await authorizeDashboardRequest(request);
    if ("response" in auth) return auth.response;
    const { userId } = auth;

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
        where: {
          OR: [
            { entries: { some: { account: { userId } } } },
            { currencyWalletEntries: { some: { wallet: { userId } } } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          type: true,
          reason: true,
          createdAt: true,
          externalTransfer: {
            select: { status: true, rail: true, externalReference: true },
          },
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
          currencyWalletEntries: {
            where: { wallet: { userId } },
            select: {
              direction: true,
              amount: true,
              wallet: { select: { currency: true } },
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
        INNER JOIN ledger_transactions ON ledger_transactions.id = entries.transaction_id
        WHERE accounts.user_id = ${userId}::uuid
          AND entries.direction = 'DEBIT'
          AND ledger_transactions.type <> 'currency_conversion'
          AND entries.created_at >= ${firstMonth}
        GROUP BY date_trunc('month', entries.created_at), accounts.currency
        ORDER BY month ASC
      `,
    ]);

    if (!user) {
      return Response.json(
        {
          code: "PROFILE_NOT_FOUND",
          error:
            "Your sign-in is valid, but the banking profile linked to it was not found. Contact support before trying to register again.",
        },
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
        transferRequestsEnabled: user.accounts.some(
          (account) =>
            !account.isDemo &&
            account.status === "ACTIVE" &&
            account.verificationStatus === "VERIFIED" &&
            account.transferAccess &&
            !account.transferSuspended,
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
          externalTransfer: transaction.externalTransfer
            ? {
                status: transaction.externalTransfer.status,
                rail: transaction.externalTransfer.rail,
                externalReference: transaction.externalTransfer.externalReference,
              }
            : null,
          entries: [
            ...transaction.entries.flatMap((entry) =>
            entry.account
              ? [{
                  direction: entry.direction,
                  amount: entry.amount.toString(),
                  currency: entry.account.currency,
                  accountNumberLastFour: entry.account.accountNumber.slice(-4),
                  accountLabel: `•••• ${entry.account.accountNumber.slice(-4)}`,
                }]
              : [],
            ),
            ...transaction.currencyWalletEntries.map((entry) => ({
              direction: entry.direction,
              amount: entry.amount.toString(),
              currency: entry.wallet.currency.trim(),
              accountNumberLastFour: "",
              accountLabel: `FX wallet · ${entry.wallet.currency.trim()}`,
            })),
          ],
        })),
        spendingByMonth: spendingRows.map((row) => ({
          month: row.month.toISOString(),
          currency: row.currency.trim(),
          amount: row.amount,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not load the account dashboard.", getErrorDetails(error));
    return Response.json(
      { error: "Could not load your account dashboard. Please retry." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
