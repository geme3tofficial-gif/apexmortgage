import {
  AccountStatus,
  AdminAuditAction,
  LedgerEntryDirection,
  LedgerTransactionType,
  LedgerTransactionStatus,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { currencyMinorUnits } from "@/lib/currencies";
import {
  isResendConfigured,
  sendAdminAdjustmentNotification,
} from "@/lib/email/admin-adjustment";
import { createCustomerBalanceNotification } from "@/lib/customer-notifications";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maximumBalance = new Prisma.Decimal("99999999999999999.99");
const branchFundingTypes = [
  LedgerTransactionType.BRANCH_OPENING_BALANCE,
  LedgerTransactionType.COUNTER_DEPOSIT,
  LedgerTransactionType.COUNTER_WITHDRAWAL,
  LedgerTransactionType.INTERNAL_TRANSFER,
];

class FundingConflictError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseAmount(value: unknown): Prisma.Decimal | null {
  if (
    typeof value !== "string" ||
    !/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(value)
  ) {
    return null;
  }

  const amount = new Prisma.Decimal(value);
  return amount.gt(0) && amount.lte(maximumBalance) ? amount : null;
}

function isFundingSchemaNotReady(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function fundingSchemaNotReadyResponse() {
  return Response.json(
    {
      error:
        "Funding database tables are not installed. Apply pending migrations with npm run db:migrate:deploy.",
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

export async function GET(request: Request) {
  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const searchParams = new URL(request.url).searchParams;
  const search = searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const branchId = searchParams.get("branchId")?.trim() ?? "";
  if (branchId && !uuidPattern.test(branchId)) {
    return Response.json({ error: "Invalid branch selection." }, { status: 400 });
  }
  const fundingData = await Promise.all([
    prisma.branchCashAccount.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, currency: true, balance: true },
    }),
    prisma.ledgerTransaction.findMany({
      where: {
        type: { in: branchFundingTypes },
        ...(branchId
          ? { entries: { some: { branchCashAccountId: branchId } } }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        type: true,
        reason: true,
        createdAt: true,
        adminActorUserId: true,
        entries: {
          select: {
            direction: true,
            amount: true,
            account: {
              select: {
                id: true,
                accountNumber: true,
                accountType: true,
                currency: true,
                userId: true,
                user: { select: { firstName: true, lastName: true } },
              },
            },
            branchCashAccount: {
              select: { id: true, name: true, currency: true },
            },
          },
        },
      },
    }),
  ]).catch((error: unknown) => {
    if (isFundingSchemaNotReady(error)) return null;
    throw error;
  });
  if (!fundingData) return fundingSchemaNotReadyResponse();
  const [branches, transactions] = fundingData;

  let accounts: Array<{
    id: string;
    accountNumber: string;
    accountType: string;
    currency: string;
    balance: Prisma.Decimal;
    userId: string;
    user: { firstName: string; lastName: string };
  }> = [];
  let emailRows: Array<{ id: string; email: string }> = [];

  if (search.length >= 2) {
    const emailUserIds = search.includes("@")
      ? (
          await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT id::text AS id
            FROM auth.users
            WHERE email ILIKE ${`%${search}%`}
            LIMIT 100
          `
        ).map(({ id }) => id)
      : [];
    accounts = await prisma.account.findMany({
      where: {
        isDemo: false,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        OR: [
          { accountNumber: { contains: search } },
          { user: { firstName: { contains: search, mode: "insensitive" } } },
          { user: { lastName: { contains: search, mode: "insensitive" } } },
          ...(emailUserIds.length > 0
            ? [{ userId: { in: emailUserIds } }]
            : []),
        ],
      },
      orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
      take: 50,
      select: {
        id: true,
        accountNumber: true,
        accountType: true,
        currency: true,
        balance: true,
        userId: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });
    const accountUserIds = [...new Set(accounts.map(({ userId }) => userId))];
    emailRows =
      accountUserIds.length > 0
        ? await prisma.$queryRaw<Array<{ id: string; email: string }>>`
            SELECT id::text AS id, email
            FROM auth.users
            WHERE id::text IN (${Prisma.join(accountUserIds)})
          `
        : [];
  }

  const actorIds = [
    ...new Set(
      transactions
        .map(({ adminActorUserId }) => adminActorUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const actorEmailRows =
    actorIds.length > 0
      ? await prisma.$queryRaw<Array<{ id: string; email: string }>>`
          SELECT id::text AS id, email
          FROM auth.users
          WHERE id::text IN (${Prisma.join(actorIds)})
        `
      : [];
  const emailById = new Map(
    [...emailRows, ...actorEmailRows].map(({ id, email }) => [id, email]),
  );

  return Response.json(
    {
      branches: branches.map((branch) => ({
        ...branch,
        currency: branch.currency.trim(),
        balance: branch.balance.toString(),
      })),
      accounts: accounts.map((account) => ({
        id: account.id,
        accountNumber: account.accountNumber,
        accountNumberLastFour: account.accountNumber.slice(-4),
        accountType: account.accountType,
        currency: account.currency.trim(),
        balance: account.balance.toString(),
        userName: `${account.user.firstName} ${account.user.lastName}`,
        userEmail: emailById.get(account.userId) ?? null,
      })),
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        reason: transaction.reason,
        createdAt: transaction.createdAt.toISOString(),
        adminActorEmail: transaction.adminActorUserId
          ? (emailById.get(transaction.adminActorUserId) ?? null)
          : null,
        entries: transaction.entries.map((entry) => ({
          direction: entry.direction,
          amount: entry.amount.toString(),
          account: entry.account
            ? {
                accountId: entry.account.id,
                accountNumber: entry.account.accountNumber,
                accountNumberLastFour: entry.account.accountNumber.slice(-4),
                accountType: entry.account.accountType,
                userId: entry.account.userId,
                currency: entry.account.currency.trim(),
                userName: `${entry.account.user.firstName} ${entry.account.user.lastName}`,
              }
            : null,
          branch: entry.branchCashAccount
            ? {
                branchId: entry.branchCashAccount.id,
                name: entry.branchCashAccount.name,
                currency: entry.branchCashAccount.currency.trim(),
              }
            : null,
        })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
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

  try {
    return await postFunding(request, actorUserId);
  } catch (error) {
    console.error("Admin funding POST failed", error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? `Funding request failed: ${error.message}`
            : "Funding request failed.",
      },
      { status: 500 },
    );
  }
}

async function postFunding(request: Request, actorUserId: string) {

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
    return Response.json({ error: "Invalid funding transaction." }, { status: 400 });
  }

  const accountId = body.accountId;
  const sourceAccountId = body.sourceAccountId;
  const destinationAccountId = body.destinationAccountId;
  const manualTransfer = isRecord(body.manualTransfer)
    ? body.manualTransfer
    : null;
  const manualTransferFields =
    manualTransfer &&
    typeof manualTransfer.sourceAccountName === "string" &&
    typeof manualTransfer.sourceAccountNumber === "string" &&
    typeof manualTransfer.sourceBankName === "string" &&
    typeof manualTransfer.destinationAccountName === "string" &&
    typeof manualTransfer.destinationAccountNumber === "string" &&
    typeof manualTransfer.destinationBankName === "string";
  const branchCashAccountId = body.branchCashAccountId;
  const direction = body.direction;
  const amount = parseAmount(body.amount);
  const reason =
    typeof body.description === "string" ? body.description.trim() : "";
  const requestedStatus =
    typeof body.status === "string" ? body.status.trim().toUpperCase().replaceAll("-", "_") : "SUCCESSFUL";
  const transactionStatus =
    requestedStatus === "PENDING"
      ? LedgerTransactionStatus.PENDING
      : requestedStatus === "IN_PROGRESS"
        ? LedgerTransactionStatus.IN_PROGRESS
        : requestedStatus === "FAILED"
          ? LedgerTransactionStatus.FAILED
          : LedgerTransactionStatus.SUCCESSFUL;
  const transactionDateValue =
    typeof body.transactionDate === "string"
      ? body.transactionDate.trim()
      : "";
  const transactionDate =
    transactionDateValue && /^\d{4}-\d{2}-\d{2}$/.test(transactionDateValue)
      ? new Date(`${transactionDateValue}T12:00:00.000Z`)
      : null;
  if (transactionDateValue && (!transactionDate || Number.isNaN(transactionDate.getTime()))) {
    return Response.json({ error: "Provide a valid transaction date." }, { status: 400 });
  }

  const validTransfer =
    direction === "TRANSFER" &&
    ((typeof sourceAccountId === "string" &&
      uuidPattern.test(sourceAccountId) &&
      typeof destinationAccountId === "string" &&
      uuidPattern.test(destinationAccountId) &&
      sourceAccountId !== destinationAccountId) ||
      Boolean(manualTransferFields));
  const validCounter =
    (direction === "CREDIT" || direction === "DEBIT") &&
    typeof accountId === "string" &&
    uuidPattern.test(accountId);
  const counterAccountId =
    typeof accountId === "string" ? accountId : null;

  if (
    (!validTransfer && !validCounter) ||
    typeof branchCashAccountId !== "string" ||
    !uuidPattern.test(branchCashAccountId) ||
    !amount ||
    reason.length < 8 ||
    reason.length > 500
  ) {
    const validationError =
      !validTransfer && !validCounter
        ? "Provide verified source/destination accounts or a counter account."
        : typeof branchCashAccountId !== "string" || !uuidPattern.test(branchCashAccountId)
          ? "Provide a valid branch."
          : !amount
            ? "Provide a valid amount."
            : "Description must be 8 to 500 characters.";
    return Response.json(
      { error: validationError },
      { status: 400 },
    );
  }

  if (direction === "TRANSFER") {
    if (manualTransferFields && manualTransfer) {
      const manualResult = await prisma.$transaction(async (transaction) => {
        const branch = await transaction.branchCashAccount.findUnique({
          where: { id: branchCashAccountId as string },
          select: { id: true, name: true, currency: true, isActive: true },
        });
        if (!branch || !branch.isActive) {
          return { error: "The selected branch is unavailable or archived." };
        }
        const sourceAccountNumber = String(manualTransfer.sourceAccountNumber).trim();
        const destinationAccountNumber = String(manualTransfer.destinationAccountNumber).trim();
        const [sourceAccount, destinationAccount] = await Promise.all([
          sourceAccountNumber
            ? transaction.account.findUnique({ where: { accountNumber: sourceAccountNumber } })
            : null,
          destinationAccountNumber
            ? transaction.account.findUnique({ where: { accountNumber: destinationAccountNumber } })
            : null,
        ]);
        const ledgerEntries: Prisma.LedgerEntryUncheckedCreateWithoutTransactionInput[] = [
          { branchCashAccountId: branch.id, direction: LedgerEntryDirection.DEBIT, amount: amount as Prisma.Decimal, ...(transactionDate ? { createdAt: transactionDate } : {}) },
          { branchCashAccountId: branch.id, direction: LedgerEntryDirection.CREDIT, amount: amount as Prisma.Decimal, ...(transactionDate ? { createdAt: transactionDate } : {}) },
        ];
        if (sourceAccount) {
          ledgerEntries.push({ accountId: sourceAccount.id, direction: LedgerEntryDirection.DEBIT, amount: amount as Prisma.Decimal, ...(transactionDate ? { createdAt: transactionDate } : {}) });
          await transaction.account.update({
            where: { id: sourceAccount.id },
            data: { balance: { decrement: amount as Prisma.Decimal } },
          });
        }
        if (destinationAccount) {
          ledgerEntries.push({ accountId: destinationAccount.id, direction: LedgerEntryDirection.CREDIT, amount: amount as Prisma.Decimal, ...(transactionDate ? { createdAt: transactionDate } : {}) });
          await transaction.account.update({
            where: { id: destinationAccount.id },
            data: { balance: { increment: amount as Prisma.Decimal } },
          });
        }
        const ledgerTransaction = await transaction.ledgerTransaction.create({
          data: {
            id: randomUUID(),
            type: LedgerTransactionType.INTERNAL_TRANSFER,
            ...(transactionStatus ? { status: transactionStatus } : {}),
            adminActorUserId: actorUserId,
            ...(transactionDate ? { createdAt: transactionDate } : {}),
            reason: `${reason} | From ${typeof manualTransfer.sourceAccountType === "string" && manualTransfer.sourceAccountType.trim() ? `${manualTransfer.sourceAccountType.trim()} ` : ""}${String(manualTransfer.sourceAccountName)} (${String(manualTransfer.sourceAccountNumber)}, ${String(manualTransfer.sourceBankName)}) to ${typeof manualTransfer.destinationAccountType === "string" && manualTransfer.destinationAccountType.trim() ? `${manualTransfer.destinationAccountType.trim()} ` : ""}${String(manualTransfer.destinationAccountName)} (${String(manualTransfer.destinationAccountNumber)}, ${String(manualTransfer.destinationBankName)})`,
            entries: {
              create: ledgerEntries,
            },
          },
          select: { id: true },
        });
        await transaction.adminAuditLog.create({
          data: {
            actorUserId,
            ...(sourceAccount ? { accountId: sourceAccount.id } : {}),
            branchCashAccountId: branch.id,
            action: AdminAuditAction.BRANCH_COUNTER_TRANSACTION,
            changedFields: "transfer",
            previousValue: amount.toString(),
            newValue: amount.toString(),
            reason: `${reason} | Source ${String(manualTransfer.sourceAccountNumber)}; destination ${String(manualTransfer.destinationAccountNumber)}`,
          },
        });
        return {
          transactionId: ledgerTransaction.id,
          type: LedgerTransactionType.INTERNAL_TRANSFER,
          branchName: branch.name,
          currency: branch.currency.trim(),
          sourceAccountNumber:
            String(manualTransfer.sourceAccountNumber),
          destinationAccountNumber:
            String(manualTransfer.destinationAccountNumber),
        };
      }).catch((error: unknown) => {
        if (isFundingSchemaNotReady(error)) return { schemaNotReady: true as const };
        throw error;
      });
      if ("schemaNotReady" in manualResult) return fundingSchemaNotReadyResponse();
      if ("error" in manualResult) {
        return Response.json({ error: manualResult.error }, { status: 400 });
      }
      return Response.json(manualResult, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    const transferResult = await prisma.$transaction(async (transaction) => {
      const [source, destination, branch] = await Promise.all([
        transaction.account.findUnique({
          where: { id: sourceAccountId as string },
          select: {
            id: true,
            accountNumber: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            isDemo: true,
          },
        }),
        transaction.account.findUnique({
          where: { id: destinationAccountId as string },
          select: {
            id: true,
            accountNumber: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            isDemo: true,
          },
        }),
        transaction.branchCashAccount.findUnique({
          where: { id: branchCashAccountId },
          select: { id: true, name: true, currency: true, isActive: true },
        }),
      ]);
      if (
        !source ||
        !destination ||
        source.isDemo ||
        destination.isDemo ||
        source.status !== AccountStatus.ACTIVE ||
        destination.status !== AccountStatus.ACTIVE ||
        source.verificationStatus !== VerificationStatus.VERIFIED ||
        destination.verificationStatus !== VerificationStatus.VERIFIED
      ) {
        return { error: "Only active, verified non-demo accounts can be transferred." };
      }
      if (!branch || !branch.isActive) {
        return { error: "The selected branch is unavailable or archived." };
      }
      if (
        source.currency.trim() !== destination.currency.trim() ||
        source.currency.trim() !== branch.currency.trim()
      ) {
        return { error: "The source, destination, and branch must use the same currency." };
      }
      if (amount.decimalPlaces() > currencyMinorUnits(source.currency.trim())) {
        return { error: "Yen transfer amounts must be whole numbers." };
      }
      if (source.balance.lt(amount)) {
        return { error: "The source account has insufficient funds." };
      }
      if (destination.balance.add(amount).gt(maximumBalance)) {
        return { error: "The destination account balance limit would be exceeded." };
      }

      const debit = await transaction.account.updateMany({
        where: { id: source.id, balance: source.balance, isDemo: false },
        data: { balance: source.balance.sub(amount) },
      });
      const credit = await transaction.account.updateMany({
        where: { id: destination.id, balance: destination.balance, isDemo: false },
        data: { balance: destination.balance.add(amount) },
      });
      if (debit.count !== 1 || credit.count !== 1) {
        throw new FundingConflictError("An account changed during processing. Refresh and retry.");
      }

      const ledgerTransaction = await transaction.ledgerTransaction.create({
        data: {
          id: randomUUID(),
          type: LedgerTransactionType.INTERNAL_TRANSFER,
          status: transactionStatus,
          adminActorUserId: actorUserId,
          ...(transactionDate ? { createdAt: transactionDate } : {}),
          reason,
          entries: {
            create: [
              { accountId: source.id, direction: LedgerEntryDirection.DEBIT, amount, ...(transactionDate ? { createdAt: transactionDate } : {}) },
              { accountId: destination.id, direction: LedgerEntryDirection.CREDIT, amount, ...(transactionDate ? { createdAt: transactionDate } : {}) },
              { branchCashAccountId: branch.id, direction: LedgerEntryDirection.DEBIT, amount, ...(transactionDate ? { createdAt: transactionDate } : {}) },
              { branchCashAccountId: branch.id, direction: LedgerEntryDirection.CREDIT, amount, ...(transactionDate ? { createdAt: transactionDate } : {}) },
            ],
          },
        },
        select: { id: true },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorUserId,
          accountId: source.id,
          action: AdminAuditAction.BRANCH_COUNTER_TRANSACTION,
          previousValue: source.balance.toString(),
          newValue: source.balance.sub(amount).toString(),
          changedFields: "balance",
          reason: `${reason} (destination account ${destination.accountNumber})`,
        },
      });
      return {
        transactionId: ledgerTransaction.id,
        type: LedgerTransactionType.INTERNAL_TRANSFER,
        sourceAccountNumberLastFour: source.accountNumber.slice(-4),
        destinationAccountNumberLastFour: destination.accountNumber.slice(-4),
        branchName: branch.name,
        currency: source.currency.trim(),
      };
    }).catch((error: unknown) => {
      if (isFundingSchemaNotReady(error)) return { schemaNotReady: true as const };
      if (error instanceof FundingConflictError) return { error: error.message, conflict: true as const };
      throw error;
    });
    if ("schemaNotReady" in transferResult) return fundingSchemaNotReadyResponse();
    if ("error" in transferResult) {
      return Response.json({ error: transferResult.error }, { status: "conflict" in transferResult ? 409 : 400 });
    }
    return Response.json(transferResult, { status: 201, headers: { "Cache-Control": "no-store" } });
  }

  const result = await prisma.$transaction(async (transaction) => {
    const [account, branch] = await Promise.all([
      transaction.account.findUnique({
        where: { id: counterAccountId as string },
        select: {
          id: true,
          userId: true,
          accountNumber: true,
          currency: true,
          balance: true,
          status: true,
          verificationStatus: true,
          isDemo: true,
          user: { select: { firstName: true } },
        },
      }),
      transaction.branchCashAccount.findUnique({
        where: { id: branchCashAccountId },
        select: {
          id: true,
          name: true,
          currency: true,
          balance: true,
          isActive: true,
        },
      }),
    ]);

    if (
      !account ||
      account.isDemo ||
      account.status !== AccountStatus.ACTIVE ||
      account.verificationStatus !== VerificationStatus.VERIFIED
    ) {
      return { error: "Only active, verified non-demo accounts can be processed." };
    }
    if (!branch) {
      return { error: "The selected branch cash account is unavailable." };
    }
    if (!branch.isActive) {
      return { error: "The selected branch is archived and cannot process transactions." };
    }
    const emailRows = await transaction.$queryRaw<Array<{ email: string }>>`
      SELECT email FROM auth.users WHERE id = ${account.userId}::uuid LIMIT 1
    `;
    const recipientEmail = emailRows[0]?.email;
    if (amount.decimalPlaces() > currencyMinorUnits(account.currency.trim())) {
      return { error: "Yen amounts must be whole numbers." };
    }
    if (direction === "DEBIT" && account.balance.lt(amount)) {
      return { error: "The customer account has insufficient funds." };
    }
    if (direction === "CREDIT" && branch.balance.lt(amount)) {
      return { error: "The branch cash account has insufficient funds." };
    }

    const accountBalance =
      direction === "CREDIT"
        ? account.balance.add(amount)
        : account.balance.sub(amount);
    const branchBalance =
      direction === "CREDIT"
        ? branch.balance.sub(amount)
        : branch.balance.add(amount);

    if (accountBalance.gt(maximumBalance) || branchBalance.gt(maximumBalance)) {
      return { error: "The resulting balance exceeds the supported account limit." };
    }

    const accountUpdate = await transaction.account.updateMany({
      where: {
        id: account.id,
        balance: account.balance,
        isDemo: false,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        currency: account.currency,
      },
      data: { balance: accountBalance },
    });
    if (accountUpdate.count !== 1) {
      throw new FundingConflictError(
        "The customer account changed during processing. Refresh and retry.",
      );
    }

    const branchUpdate = await transaction.branchCashAccount.updateMany({
      where: {
        id: branch.id,
        balance: branch.balance,
        isActive: true,
      },
      data: { balance: branchBalance },
    });
    if (branchUpdate.count !== 1) {
      throw new FundingConflictError(
        "The branch cash account changed during processing. Refresh and retry.",
      );
    }

    const customerDirection =
      direction === "CREDIT"
        ? LedgerEntryDirection.CREDIT
        : LedgerEntryDirection.DEBIT;
    const branchDirection =
      direction === "CREDIT"
        ? LedgerEntryDirection.DEBIT
        : LedgerEntryDirection.CREDIT;
    const ledgerTransaction = await transaction.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        type:
          direction === "CREDIT"
            ? LedgerTransactionType.COUNTER_DEPOSIT
            : LedgerTransactionType.COUNTER_WITHDRAWAL,
        status: transactionStatus,
        adminActorUserId: actorUserId,
        ...(transactionDate ? { createdAt: transactionDate } : {}),
        reason,
        entries: {
          create: [
            {
              accountId: account.id,
              direction: customerDirection,
              amount,
              ...(transactionDate ? { createdAt: transactionDate } : {}),
            },
            {
              branchCashAccountId: branch.id,
              direction: branchDirection,
              amount,
              ...(transactionDate ? { createdAt: transactionDate } : {}),
            },
          ],
        },
      },
      select: { id: true },
    });

    const customerNotification = await createCustomerBalanceNotification(
      transaction,
      {
        userId: account.userId,
        accountId: account.id,
        ledgerTransactionId: ledgerTransaction.id,
        accountNumberLastFour: account.accountNumber.slice(-4),
        currency: account.currency,
        direction: customerDirection,
        amount,
        newBalance: accountBalance,
        reason,
      },
    );
    const emailNotification =
      recipientEmail && isResendConfigured()
        ? await transaction.adminAdjustmentNotification.create({
            data: {
              ledgerTransactionId: ledgerTransaction.id,
              userId: account.userId,
              accountId: account.id,
              recipientEmail,
              recipientFirstName: account.user.firstName,
              accountNumberLastFour: account.accountNumber.slice(-4),
              currency: account.currency,
              direction: customerDirection,
              amount,
              previousBalance: account.balance,
              newBalance: accountBalance,
              reason,
            },
            select: { id: true },
          })
        : null;

    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        accountId: account.id,
        userId: account.userId,
        action: AdminAuditAction.BRANCH_COUNTER_TRANSACTION,
        previousValue: account.balance.toString(),
        newValue: accountBalance.toString(),
        changedFields: "balance",
        reason,
      },
    });

    return {
      transactionId: ledgerTransaction.id,
      customerNotificationId: customerNotification.id,
      emailNotificationId: emailNotification?.id ?? null,
      type:
        direction === "CREDIT"
          ? LedgerTransactionType.COUNTER_DEPOSIT
          : LedgerTransactionType.COUNTER_WITHDRAWAL,
      accountBalance: accountBalance.toString(),
      branchBalance: branchBalance.toString(),
      currency: account.currency.trim(),
      accountNumberLastFour: account.accountNumber.slice(-4),
      branchName: branch.name,
    };
  }).catch((error: unknown) => {
    if (isFundingSchemaNotReady(error)) return { schemaNotReady: true as const };
    if (error instanceof FundingConflictError) {
      return { error: error.message, conflict: true as const };
    }
    throw error;
  });

  if ("schemaNotReady" in result) return fundingSchemaNotReadyResponse();
  if ("error" in result) {
    return Response.json(
      { error: result.error },
      { status: "conflict" in result ? 409 : 400 },
    );
  }

  const { emailNotificationId, ...fundingResult } = result;
  const notification = emailNotificationId
    ? await sendAdminAdjustmentNotification(emailNotificationId)
    : null;
  return Response.json(
    {
      ...fundingResult,
      notification: notification
        ? {
        status: notification.status,
        error: notification.error ?? null,
        }
        : null,
    },
    {
    status: 201,
    headers: { "Cache-Control": "no-store" },
    },
  );
}
