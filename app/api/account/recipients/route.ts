import { RecipientAccountType } from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const recipientAccountTypes: Record<string, RecipientAccountType> = {
  checking: RecipientAccountType.CHECKING,
  savings: RecipientAccountType.SAVINGS,
  current: RecipientAccountType.CURRENT,
};

function lastFour(value: string) {
  return value.replace(/[\s-]/g, "").slice(-4).toUpperCase();
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const recipients = await prisma.recipient.findMany({
    where: { userId: auth.userId, isActive: true },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      accountHolderName: true,
      country: true,
      routingNumberLastFour: true,
      accountNumberLastFour: true,
      accountType: true,
      createdAt: true,
    },
  });

  return Response.json(
    { recipients },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid recipient details." }, { status: 400 });
  }

  const accountHolderName = readString(body, "accountHolderName", 150);
  const country = readString(body, "country", 100);
  const routingNumber = readString(body, "routingNumber", 34, 4);
  const accountNumber = readString(body, "accountNumber", 34, 4);
  const accountTypeValue = readString(body, "accountType", 16);
  const accountType = accountTypeValue
    ? recipientAccountTypes[accountTypeValue.toLowerCase()]
    : undefined;

  if (
    !accountHolderName ||
    !country ||
    !routingNumber ||
    !accountNumber ||
    !accountType ||
    !/^[a-zA-Z0-9 -]+$/.test(routingNumber) ||
    !/^[a-zA-Z0-9 -]+$/.test(accountNumber)
  ) {
    return Response.json(
      { error: "Enter valid recipient and bank account details." },
      { status: 400 },
    );
  }

  const recipient = await prisma.recipient.create({
    data: {
      userId: auth.userId,
      accountHolderName,
      country,
      routingNumberLastFour: lastFour(routingNumber),
      accountNumberLastFour: lastFour(accountNumber),
      accountType,
    },
    select: {
      id: true,
      accountHolderName: true,
      country: true,
      routingNumberLastFour: true,
      accountNumberLastFour: true,
      accountType: true,
      createdAt: true,
    },
  });

  return Response.json(
    { recipient },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
