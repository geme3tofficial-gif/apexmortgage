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

    const [user, security, transactions, movementRequests, spendingRows] = await prisma.$transaction([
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
            select: {
              status: true,
              rail: true,
              externalReference: true,
              recipient: {
                select: {
                  accountHolderName: true,
                  bankName: true,
                  accountNumberLastFour: true,
                },
              },
            },
          },
          moneyMovementRequest: {
            select: { status: true },
          },
          entries: {
            select: {
              direction: true,
              amount: true,
              account: {
                select: {
                  accountNumber: true,
                  currency: true,
                  user: { select: { id: true, firstName: true, lastName: true } },
                },
              },
              branchCashAccount: { select: { name: true, currency: true } },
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
      prisma.moneyMovementRequest.findMany({
        where: { account: { userId }, ledgerTransactionId: null },
        orderBy: { createdAt: "desc" },
        take: 20,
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
              user: { select: { id: true, firstName: true, lastName: true } },
            },
          },
          destinationAccount: {
            select: {
              accountNumber: true,
              user: { select: { id: true, firstName: true, lastName: true } },
            },
          },
          recipient: {
            select: {
              accountHolderName: true,
              bankName: true,
              accountNumberLastFour: true,
            },
          },
          branchCashAccount: { select: { name: true, currency: true } },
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
            accountNumber,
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
        transactions: [
          ...transactions.map((transaction) => {
            const entries = [
              ...transaction.entries.flatMap((entry) => {
                if (!entry.account) return [];
                const lastFour = entry.account.accountNumber.slice(-4);
                return [{
                  direction: entry.direction,
                  amount: entry.amount.toString(),
                  currency: entry.account.currency.trim(),
                  accountNumberLastFour: lastFour,
                  accountLabel: `•••• ${lastFour}`,
                  accountHolderName:
                    `${entry.account.user.firstName} ${entry.account.user.lastName}`.trim(),
                  branchName: null,
                  isCustomerAccount: entry.account.user.id === userId,
                }];
              }),
              ...transaction.entries.flatMap((entry) =>
                entry.branchCashAccount
                  ? [{
                      direction: entry.direction,
                      amount: entry.amount.toString(),
                      currency: entry.branchCashAccount.currency.trim(),
                      accountNumberLastFour: "",
                      accountLabel: `Branch cash · ${entry.branchCashAccount.name}`,
                      accountHolderName: entry.branchCashAccount.name,
                      branchName: entry.branchCashAccount.name,
                      isCustomerAccount: false,
                    }]
                  : [],
              ),
              ...transaction.currencyWalletEntries.map((entry) => ({
                direction: entry.direction,
                amount: entry.amount.toString(),
                currency: entry.wallet.currency.trim(),
                accountNumberLastFour: "",
                accountLabel: `FX wallet · ${entry.wallet.currency.trim()}`,
                accountHolderName: "FX wallet",
                branchName: null,
                isCustomerAccount: true,
              })),
            ];
            const parties = entries.map((entry) => ({
              role: entry.direction === "DEBIT" ? "SENDER" as const : "RECEIVER" as const,
              name: entry.branchName
                ? `Branch · ${entry.accountHolderName}`
                : entry.accountHolderName,
              details: entry.accountLabel,
            }));
            if (transaction.externalTransfer) {
              parties.push({
                role: "RECEIVER",
                name: transaction.externalTransfer.recipient.accountHolderName,
                details: [
                  transaction.externalTransfer.recipient.bankName,
                  `•••• ${transaction.externalTransfer.recipient.accountNumberLastFour}`,
                ].filter(Boolean).join(" · "),
              });
            } else if (parties.length === 1) {
              parties.push({
                role: parties[0].role === "SENDER" ? "RECEIVER" : "SENDER",
                name: "Surecrest Bank",
                details: "Bank",
              });
            }
            const status =
              transaction.externalTransfer?.status === "PENDING" ||
              transaction.moneyMovementRequest?.status === "PENDING"
                ? "IN_PROGRESS"
                : transaction.externalTransfer?.status === "FAILED" ||
                    transaction.moneyMovementRequest?.status === "REJECTED"
                  ? "FAILED"
                  : "SUCCESSFUL";
            return {
              id: transaction.id,
              type: transaction.type,
              reason: transaction.reason,
              createdAt: transaction.createdAt.toISOString(),
              status,
              externalTransfer: transaction.externalTransfer
                ? {
                    status: transaction.externalTransfer.status,
                    rail: transaction.externalTransfer.rail,
                    externalReference: transaction.externalTransfer.externalReference,
                    recipient: {
                      accountHolderName:
                        transaction.externalTransfer.recipient.accountHolderName,
                      bankName: transaction.externalTransfer.recipient.bankName,
                      accountNumberLastFour:
                        transaction.externalTransfer.recipient.accountNumberLastFour,
                    },
                  }
                : null,
              entries: entries
                .filter((entry) => entry.isCustomerAccount)
                .map((entry) => ({
                  direction: entry.direction,
                  amount: entry.amount,
                  currency: entry.currency,
                  accountNumberLastFour: entry.accountNumberLastFour,
                  accountLabel: entry.accountLabel,
                  accountHolderName: entry.accountHolderName,
                  branchName: entry.branchName,
                })),
              parties,
            };
          }),
          ...movementRequests.map((movement) => {
            const isDeposit = movement.type === "COUNTER_DEPOSIT";
            const accountDirection = isDeposit ? "CREDIT" : "DEBIT";
            const lastFour = movement.account.accountNumber.slice(-4);
            const accountName =
              `${movement.account.user.firstName} ${movement.account.user.lastName}`.trim();
            const accountEntry = {
              direction: accountDirection,
              amount: movement.amount.toString(),
              currency: movement.currency.trim(),
              accountNumberLastFour: lastFour,
              accountLabel: `•••• ${lastFour}`,
              accountHolderName: accountName,
              branchName: null,
              isCustomerAccount: true,
            };
            const destinationEntry = movement.destinationAccount
              ? {
                  direction: "CREDIT",
                  amount: movement.amount.toString(),
                  currency: movement.currency.trim(),
                  accountNumberLastFour:
                    movement.destinationAccount.accountNumber.slice(-4),
                  accountLabel: `•••• ${movement.destinationAccount.accountNumber.slice(-4)}`,
                  accountHolderName:
                    `${movement.destinationAccount.user.firstName} ${movement.destinationAccount.user.lastName}`.trim(),
                  branchName: null,
                  isCustomerAccount: movement.destinationAccount.user.id === userId,
                }
              : null;
            const branchEntry = movement.branchCashAccount
              ? {
                  direction: isDeposit ? "DEBIT" : "CREDIT",
                  amount: movement.amount.toString(),
                  currency: movement.branchCashAccount?.currency.trim() ?? movement.currency.trim(),
                  accountNumberLastFour: "",
                  accountLabel: `Branch cash · ${movement.branchCashAccount.name}`,
                  accountHolderName: movement.branchCashAccount.name,
                  branchName: movement.branchCashAccount.name,
                  isCustomerAccount: false,
                }
              : null;
            const entries = [
              accountEntry,
              ...(destinationEntry ? [destinationEntry] : []),
              ...(branchEntry ? [branchEntry] : []),
            ];
            const parties = entries.map((entry) => ({
              role: entry.direction === "DEBIT" ? "SENDER" as const : "RECEIVER" as const,
              name: entry.branchName
                ? `Branch · ${entry.accountHolderName}`
                : entry.accountHolderName,
              details: entry.accountLabel,
            }));
            if (movement.recipient) {
              parties.push({
                role: "RECEIVER",
                name: movement.recipient.accountHolderName,
                details: [
                  movement.recipient.bankName,
                  `•••• ${movement.recipient.accountNumberLastFour}`,
                ].filter(Boolean).join(" · "),
              });
            }
            return {
              id: movement.id,
              type: movement.type,
              reason: movement.reason,
              createdAt: movement.createdAt.toISOString(),
              status: movement.status === "PENDING" ? "IN_PROGRESS" : "FAILED",
              externalTransfer: null,
              entries: entries
                .filter((entry) => entry.isCustomerAccount)
                .map((entry) => ({
                  direction: entry.direction,
                  amount: entry.amount,
                  currency: entry.currency,
                  accountNumberLastFour: entry.accountNumberLastFour,
                  accountLabel: entry.accountLabel,
                  accountHolderName: entry.accountHolderName,
                  branchName: entry.branchName,
                })),
              parties,
            };
          }),
        ]
          .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
          .slice(0, 20),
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
    const details = getErrorDetails(error);
    console.error("Could not load the account dashboard.", details);
    return Response.json(
      {
        error: "Could not load your account dashboard. Please retry.",
        ...(process.env.NODE_ENV !== "production"
          ? {
              detail:
                error instanceof Error
                  ? `${details.errorCode ? `${details.errorCode}: ` : ""}${error.message}`
                  : "Unknown dashboard error.",
            }
          : {}),
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
