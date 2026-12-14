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
import { prisma } from "@/lib/prisma";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

const accountTypes: Record<string, AccountType> = {
  checking: AccountType.CHECKING,
  savings: AccountType.SAVINGS,
  current: AccountType.CURRENT,
};
const currencies = new Set(["USD", "EUR", "GBP", "CAD"]);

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

  const accounts = await prisma.account.findMany({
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
  });

  return Response.json(
    { accounts: accounts.map(serializeAccount) },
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

  if (!accountType || !currency || !currencies.has(currency)) {
    return Response.json(
      { error: "Choose a valid deposit account type and currency." },
      { status: 400 },
    );
  }

  const profile = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { id: true },
  });

  if (!profile) {
    return Response.json({ error: "Your profile is not available." }, { status: 404 });
  }

  const account = await prisma.account.create({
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

  return Response.json(
    { account: serializeAccount(account) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
