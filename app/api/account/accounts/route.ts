import { randomInt } from "node:crypto";
import {
  AccountStatus,
  AccountType,
  VerificationStatus,
} from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { isSupportedCurrency } from "@/lib/currencies";
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

const accountTypes: Record<string, AccountType> = {
  checking: AccountType.CHECKING,
  savings: AccountType.SAVINGS,
  current: AccountType.CURRENT,
};
function createAccountNumber() {
  return String(randomInt(1_000_000_000, 10_000_000_000));
}

function serializeAccount(account: {
  id: string;
  accountNumber: string;
  accountType: AccountType;
  currency: string;
  balance: { toString(): string };
  status: AccountStatus;
  verificationStatus: VerificationStatus;
  transferAccess: boolean;
  transferSuspended: boolean;
  isDemo: boolean;
  createdAt: Date;
}) {
  return {
    id: account.id,
    accountNumberLastFour: account.accountNumber.slice(-4),
    accountType: account.accountType,
    currency: account.currency.trim(),
    balance: account.balance.toString(),
    status: account.status,
    verificationStatus: account.verificationStatus,
    transferAccess: account.transferAccess,
    transferSuspended: account.transferSuspended,
    isDemo: account.isDemo,
    createdAt: account.createdAt.toISOString(),
  };
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const [accounts, wallets] = await prisma.$transaction([
    prisma.account.findMany({
      where: { userId: auth.userId },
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
        transferSuspended: true,
        isDemo: true,
        createdAt: true,
      },
    }),
    prisma.currencyWallet.findMany({
      where: { userId: auth.userId },
      orderBy: { currency: "asc" },
      select: { id: true, currency: true, balance: true, createdAt: true },
    }),
  ]);

  return Response.json(
    {
      accounts: accounts.map(serializeAccount),
      fxWallets: wallets.map((wallet) => ({
        id: wallet.id,
        currency: wallet.currency.trim(),
        balance: wallet.balance.toString(),
        createdAt: wallet.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const typeValue = body ? readString(body, "accountType", 16) : null;
  const currencyValue = body ? readString(body, "currency", 3) : null;
  const accountType = typeValue ? accountTypes[typeValue.toLowerCase()] : null;
  const currency = currencyValue?.toUpperCase();

  if (!accountType || !currency || !isSupportedCurrency(currency)) {
    return Response.json(
      { error: "Choose a valid deposit account type and currency." },
      { status: 400 },
    );
  }

  const result = await prisma.$transaction(async (transaction) => {
    const lockedProfiles = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id
      FROM users
      WHERE id = ${auth.userId}::uuid
      FOR UPDATE
    `;
    if (lockedProfiles.length === 0) {
      return { kind: "PROFILE_NOT_FOUND" } as const;
    }

    const existingAccount = await transaction.account.findFirst({
      where: {
        userId: auth.userId,
        accountType,
        status: { not: AccountStatus.CLOSED },
      },
      select: { id: true, accountType: true },
    });
    if (existingAccount) {
      return {
        kind: "ACCOUNT_TYPE_EXISTS",
        accountType: existingAccount.accountType,
      } as const;
    }

    const account = await transaction.account.create({
      data: {
        userId: auth.userId,
        accountNumber: createAccountNumber(),
        accountType,
        currency,
        balance: "0.00",
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.PENDING,
        transferAccess: false,
        isDemo: isDemoModeEnabled(),
      },
      select: {
        id: true,
        accountNumber: true,
        accountType: true,
        currency: true,
        balance: true,
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
        isDemo: true,
        createdAt: true,
      },
    });

    return { kind: "CREATED", account } as const;
  });

  if (result.kind === "PROFILE_NOT_FOUND") {
    return Response.json({ error: "Your profile is not available." }, { status: 404 });
  }
  if (result.kind === "ACCOUNT_TYPE_EXISTS") {
    return Response.json(
      {
        error: `You can only have one open ${result.accountType.toLowerCase()} account. Close your existing account before opening another.`,
      },
      { status: 409 },
    );
  }

  return Response.json(
    { account: serializeAccount(result.account) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
