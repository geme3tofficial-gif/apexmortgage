import {
  LedgerEntryDirection,
  MoneyMovementType,
} from "@/generated/prisma/client";
import { authorizeDashboardRequest } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const directions: Record<string, LedgerEntryDirection> = {
  credit: LedgerEntryDirection.CREDIT,
  debit: LedgerEntryDirection.DEBIT,
};

function parseManualTransferReason(reason: string) {
  const markerIndex = reason.search(/\s+\|\s+From\s+/i);
  if (markerIndex < 0) return null;

  const partiesMatch = reason.slice(markerIndex).match(/\|\s+From\s+([\s\S]*)$/i);
  if (!partiesMatch) return null;
  const parties = partiesMatch[1];
  const toIndex = parties.lastIndexOf(" to ");
  if (toIndex < 0) return null;

  const parseParty = (party: string) => {
    const match = party.match(/^(.+?) \(([^,]+), ([^)]+)\)$/);
    if (!match) return null;
    const [, namedParty, accountNumber, bankName] = match;
    const accountType = ["Checking", "Current", "Savings", "Corporate"].find((type) =>
      namedParty.startsWith(`${type} `),
    );
    return {
      name: accountType ? namedParty.slice(accountType.length + 1) : namedParty,
      accountType: accountType ?? "",
      accountNumber,
      bankName,
    };
  };

  return {
    description: reason.slice(0, markerIndex).trim(),
    source: parseParty(parties.slice(0, toIndex)),
    destination: parseParty(parties.slice(toIndex + 4)),
  };
}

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

  const [transactions, movementRequests] = await prisma.$transaction([
    prisma.ledgerTransaction.findMany({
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
      status: true,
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
              accountType: true,
              currency: true,
              user: { select: { id: true, firstName: true, lastName: true } },
            },
          },
          branchCashAccount: { select: { name: true, currency: true } },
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
    }),
    prisma.moneyMovementRequest.findMany({
      where: {
        account: { userId: auth.userId },
        ledgerTransactionId: null,
        ...(search
          ? { reason: { contains: search, mode: "insensitive" as const } }
          : {}),
        ...(direction
          ? {
              type:
                direction === LedgerEntryDirection.CREDIT
                  ? MoneyMovementType.COUNTER_DEPOSIT
                  : {
                      in: [
                        MoneyMovementType.COUNTER_WITHDRAWAL,
                        MoneyMovementType.WALLET_TRANSFER,
                      ],
                    },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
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
  ]);

  return Response.json(
    {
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
                isCustomerAccount: entry.account.user.id === auth.userId,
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
          const manualTransfer = parseManualTransferReason(transaction.reason);
          const surecrestAccounts = new Map(
            transaction.entries.flatMap((entry) =>
              entry.account
                ? [[
                    entry.account.accountNumber,
                    {
                      name: `${entry.account.user.firstName} ${entry.account.user.lastName}`.trim(),
                      accountType: entry.account.accountType,
                    },
                  ] as const]
                : [],
            ),
          );
          const mapManualParty = (
            party: {
              name: string;
              accountType: string;
              accountNumber: string;
              bankName: string;
            } | null,
          ) => {
            if (!party) return null;
            const account = surecrestAccounts.get(party.accountNumber);
            const accountType =
              party.accountType ||
              (account ? account.accountType : "");
            if (account) {
              return {
                name: account.name,
                details: [
                  accountType ? accountType.toLowerCase() : "",
                  `•••• ${party.accountNumber.slice(-4)}`,
                  party.bankName,
                ].filter(Boolean).join(" · "),
              };
            }
            return {
              name: party.name,
              details: [
                accountType ? accountType.toLowerCase() : "",
                `•••• ${party.accountNumber.slice(-4)}`,
                party.bankName,
              ].filter(Boolean).join(" · "),
            };
          };
          const parties = manualTransfer
            ? [
                (() => {
                  const party = mapManualParty(manualTransfer.source);
                  return party ? { role: "SENDER" as const, ...party } : null;
                })(),
                (() => {
                  const party = mapManualParty(manualTransfer.destination);
                  return party ? { role: "RECEIVER" as const, ...party } : null;
                })(),
              ].filter(
                (party): party is { role: "SENDER" | "RECEIVER"; name: string; details: string } =>
                  Boolean(party),
              )
            : entries
                .filter((entry) => entry.branchName == null)
                .map((entry) => ({
                  role: entry.direction === "DEBIT" ? "SENDER" as const : "RECEIVER" as const,
                  name: entry.accountHolderName,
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
          } else if (!manualTransfer && parties.length === 1) {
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
                : transaction.status === "PENDING"
                  ? "IN_PROGRESS"
                  : transaction.status === "IN_PROGRESS"
                    ? "IN_PROGRESS"
                    : transaction.status === "FAILED"
                      ? "FAILED"
                      : "SUCCESSFUL";
          return {
            id: transaction.id,
            type: transaction.type,
            reason: manualTransfer?.description ?? transaction.reason,
            createdAt: transaction.createdAt.toISOString(),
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
            status,
            parties,
            branchName:
              transaction.entries.find((entry) => entry.branchCashAccount)
                ?.branchCashAccount?.name ?? null,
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
          };
        }),
        ...movementRequests.map((movement) => {
          const isDeposit = movement.type === MoneyMovementType.COUNTER_DEPOSIT;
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
                isCustomerAccount: movement.destinationAccount.user.id === auth.userId,
              }
            : null;
          const branchEntry = movement.branchCashAccount
            ? {
                direction: isDeposit ? "DEBIT" : "CREDIT",
                amount: movement.amount.toString(),
                currency: movement.currency.trim(),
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
            externalTransfer: null,
            status: movement.status === "PENDING" ? "IN_PROGRESS" : "FAILED",
            parties,
            branchName: movement.branchCashAccount?.name ?? null,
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
          };
        }),
      ]
        .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
        .slice(0, 100),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
