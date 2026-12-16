import { RecipientAccountType } from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

const recipientAccountTypes: Record<string, RecipientAccountType> = {
  CHECKING: RecipientAccountType.CHECKING,
  SAVINGS: RecipientAccountType.SAVINGS,
  CURRENT: RecipientAccountType.CURRENT,
};

const recipientSelect = {
  id: true,
  accountHolderName: true,
  accountNumberLastFour: true,
  accountType: true,
  internalAccountId: true,
  createdAt: true,
  internalAccount: { select: { currency: true } },
} as const;

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  try {
    const recipients = await prisma.recipient.findMany({
      where: {
        userId: auth.userId,
        isActive: true,
        internalAccountId: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: recipientSelect,
    });

    return Response.json(
      { recipients },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid account details." }, { status: 400 });
  }

  const accountNumber = readString(body, "accountNumber", 34, 8);
  if (!accountNumber || !/^[a-zA-Z0-9 -]+$/.test(accountNumber)) {
    return Response.json(
      { error: "Enter the recipient's full Surecrest account number." },
      { status: 400 },
    );
  }

  try {
    const account = await prisma.account.findUnique({
      where: { accountNumber },
      select: {
        id: true,
        userId: true,
        accountNumber: true,
        accountType: true,
        currency: true,
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
        isDemo: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });

    if (
      !account ||
      account.userId === auth.userId ||
      account.isDemo ||
      account.status !== "ACTIVE" ||
      account.verificationStatus !== "VERIFIED" ||
      !account.transferAccess ||
      account.transferSuspended
    ) {
      return Response.json(
        { error: "That account is not eligible to receive wallet transfers." },
        { status: 400 },
      );
    }

    const accountType = recipientAccountTypes[account.accountType];
    if (!accountType) {
      throw new Error("The recipient account has an unsupported account type.");
    }

    const recipient = await prisma.recipient.upsert({
      where: {
        userId_internalAccountId: {
          userId: auth.userId,
          internalAccountId: account.id,
        },
      },
      create: {
        userId: auth.userId,
        accountHolderName: `${account.user.firstName} ${account.user.lastName}`,
        accountNumberLastFour: account.accountNumber.slice(-4),
        accountType,
        internalAccountId: account.id,
      },
      update: { isActive: true },
      select: recipientSelect,
    });

    return Response.json(
      { recipient },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}
