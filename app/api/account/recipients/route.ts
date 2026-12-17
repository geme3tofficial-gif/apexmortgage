import {
  ExternalTransferRail,
  RecipientAccountType,
} from "@/generated/prisma/client";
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
import {
  encryptRecipientBankDetail,
  isRecipientDataEncryptionConfigured,
} from "@/lib/recipient-bank-details";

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
  rail: true,
  bankName: true,
  country: true,
  swiftBic: true,
  createdAt: true,
  internalAccount: { select: { currency: true } },
} as const;

function getExternalRail(value: unknown): ExternalTransferRail | null {
  if (value === "ACH") return ExternalTransferRail.ACH;
  if (value === "WIRE") return ExternalTransferRail.WIRE;
  if (value === "SWIFT") return ExternalTransferRail.SWIFT;
  return null;
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  try {
    const recipients = await prisma.recipient.findMany({
      where: {
        userId: auth.userId,
        isActive: true,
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

  const rail = getExternalRail(body.rail);
  if (body.rail !== undefined && !rail) {
    return Response.json({ error: "Select ACH, wire, or SWIFT." }, { status: 400 });
  }

  if (rail) {
    if (!isRecipientDataEncryptionConfigured()) {
      return Response.json(
        {
          error:
            "External beneficiaries cannot be saved until secure recipient-data encryption is configured.",
        },
        { status: 503 },
      );
    }

    const accountHolderName = readString(body, "accountHolderName", 150);
    const bankName = readString(body, "bankName", 150);
    const country = readString(body, "country", 100);
    const accountTypeValue = body.accountType;
    const accountType =
      typeof accountTypeValue === "string"
        ? recipientAccountTypes[accountTypeValue]
        : rail === ExternalTransferRail.SWIFT
          ? RecipientAccountType.CHECKING
          : undefined;
    const accountNumber = readString(body, "accountNumber", 34, 4);
    const routingNumber = readString(body, "routingNumber", 32, 4);
    const iban = readString(body, "iban", 34, 8);
    const swiftBic = readString(body, "swiftBic", 11, 8)?.toUpperCase() ?? null;
    const bankAddress = readString(body, "bankAddress", 255);
    const recipientAddress = readString(body, "recipientAddress", 255);
    const domestic = rail === ExternalTransferRail.ACH || rail === ExternalTransferRail.WIRE;
    const routingValid =
      !domestic || (routingNumber !== null && /^\d{9}$/.test(routingNumber));
    const swiftValid =
      rail !== ExternalTransferRail.SWIFT ||
      (swiftBic !== null && /^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(swiftBic));
    const destinationAccount = rail === ExternalTransferRail.SWIFT ? iban : accountNumber;

    if (
      !accountHolderName ||
      !bankName ||
      !country ||
      !accountType ||
      !destinationAccount ||
      !routingValid ||
      !swiftValid ||
      (rail === ExternalTransferRail.SWIFT && (!bankAddress || !recipientAddress)) ||
      (!domestic && !iban)
    ) {
      return Response.json(
        {
          error:
            rail === ExternalTransferRail.ACH
              ? "Enter the recipient name, bank, US routing number, account number, and account type."
              : rail === ExternalTransferRail.WIRE
                ? "Enter the recipient name, bank, US routing number, account number, and account type."
                : "Enter the recipient name, bank, country, valid SWIFT/BIC, IBAN, bank address, and recipient address.",
        },
        { status: 400 },
      );
    }

    const recipient = await prisma.recipient.create({
      data: {
        userId: auth.userId,
        accountHolderName,
        country,
        bankName,
        rail,
        accountType,
        accountNumberLastFour: destinationAccount.slice(-4),
        routingNumberLastFour: routingNumber?.slice(-4) ?? null,
        accountNumberEncrypted: accountNumber
          ? encryptRecipientBankDetail(accountNumber)
          : null,
        routingNumberEncrypted: routingNumber
          ? encryptRecipientBankDetail(routingNumber)
          : null,
        ibanEncrypted: iban ? encryptRecipientBankDetail(iban) : null,
        swiftBic,
        bankAddress,
        recipientAddress,
      },
      select: recipientSelect,
    });

    return Response.json(
      { recipient },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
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
