import { LedgerEntryDirection } from "@/generated/prisma/client";
import { authorizeDashboardRequest } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const directions: Record<string, LedgerEntryDirection> = {
  credit: LedgerEntryDirection.CREDIT,
  debit: LedgerEntryDirection.DEBIT,
};

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const search = url.searchParams.get("search")?.trim().slice(0, 100) ?? "";
  const directionValue = url.searchParams.get("direction")?.toLowerCase() ?? "";
  const direction = directionValue ? directions[directionValue] : undefined;

  if (directionValue && !direction) {
    return Response.json({ error: "Unsupported transaction filter." }, { status: 400 });
  }

  const transactions = await prisma.ledgerTransaction.findMany({
    where: {
      OR: [
        {
          entries: {
            some: {
              account: { userId: auth.userId },
              ...(direction ? { direction } : {}),
            },
          },
        },
        {
          currencyWalletEntries: {
            some: {
              wallet: { userId: auth.userId },
              ...(direction ? { direction } : {}),
            },
          },
        },
      ],
      ...(search
        ? { reason: { contains: search, mode: "insensitive" as const } }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      reason: true,
      createdAt: true,
      externalTransfer: {
        select: { status: true, rail: true, externalReference: true },
      },
      entries: {
        where: {
          OR: [
            { account: { userId: auth.userId } },
            { branchCashAccountId: { not: null } },
          ],
        },
        select: {
          direction: true,
          amount: true,
          account: {
            select: { accountNumber: true, currency: true },
          },
          branchCashAccount: { select: { name: true } },
        },
      },
      currencyWalletEntries: {
        where: { wallet: { userId: auth.userId } },
        select: {
          direction: true,
          amount: true,
          wallet: { select: { currency: true } },
        },
      },
    },
  });

  return Response.json(
    {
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
        branchName:
          transaction.entries.find((entry) => entry.branchCashAccount)
            ?.branchCashAccount?.name ?? null,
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
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
