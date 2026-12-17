import { getAuthenticatedUserId } from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import {
  decryptRecipientBankDetail,
  isRecipientDataEncryptionConfigured,
} from "@/lib/recipient-bank-details";

async function getAdminActorId() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return null;

  const role = await prisma.adminRole.findUnique({
    where: { userId },
    select: { userId: true },
  });
  return role?.userId ?? null;
}

export async function GET() {
  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  try {
    const requests = await prisma.moneyMovementRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: {
        id: true,
        type: true,
        status: true,
        rail: true,
        amount: true,
        currency: true,
        reason: true,
        createdAt: true,
        account: {
          select: {
            accountNumber: true,
            accountType: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        destinationAccount: {
          select: {
            accountNumber: true,
            accountType: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        branchCashAccount: { select: { name: true } },
        branchStaff: { select: { firstName: true, lastName: true, email: true } },
        requestedByUser: { select: { firstName: true, lastName: true } },
        recipient: {
          select: {
            accountHolderName: true,
            rail: true,
            bankName: true,
            country: true,
            accountType: true,
            accountNumberLastFour: true,
            routingNumberLastFour: true,
            accountNumberEncrypted: true,
            routingNumberEncrypted: true,
            ibanEncrypted: true,
            swiftBic: true,
            bankAddress: true,
            recipientAddress: true,
          },
        },
      },
    });
    if (
      requests.some((movement) => movement.rail && movement.recipient) &&
      !isRecipientDataEncryptionConfigured()
    ) {
      return Response.json(
        {
          error:
            "The recipient encryption key is unavailable. Restore RECIPIENT_DATA_ENCRYPTION_KEY to review external transfer requests.",
        },
        { status: 503 },
      );
    }

    return Response.json(
      {
        requests: requests.map((movement) => ({
          id: movement.id,
          type: movement.type,
          amount: movement.amount.toString(),
          currency: movement.currency.trim(),
          reason: movement.reason,
          createdAt: movement.createdAt.toISOString(),
          customerName: `${movement.account.user.firstName} ${movement.account.user.lastName}`,
          accountType: movement.account.accountType,
          accountNumberLastFour: movement.account.accountNumber.slice(-4),
          destination: movement.destinationAccount
            ? {
                name: `${movement.destinationAccount.user.firstName} ${movement.destinationAccount.user.lastName}`,
                accountType: movement.destinationAccount.accountType,
                accountNumberLastFour:
                  movement.destinationAccount.accountNumber.slice(-4),
              }
            : null,
          branchName: movement.branchCashAccount?.name ?? null,
          staffName: movement.branchStaff
            ? `${movement.branchStaff.firstName} ${movement.branchStaff.lastName}`
            : null,
          staffEmail: movement.branchStaff?.email ?? null,
          requestedByName: movement.requestedByUser
            ? `${movement.requestedByUser.firstName} ${movement.requestedByUser.lastName}`
            : null,
          rail: movement.rail,
          externalRecipient: movement.rail && movement.recipient
            ? {
                name: movement.recipient.accountHolderName,
                rail: movement.recipient.rail,
                bankName: movement.recipient.bankName,
                country: movement.recipient.country,
                accountType: movement.recipient.accountType,
                accountNumber: decryptRecipientBankDetail(
                  movement.recipient.accountNumberEncrypted,
                ),
                accountNumberLastFour:
                  movement.recipient.accountNumberLastFour,
                routingNumber: decryptRecipientBankDetail(
                  movement.recipient.routingNumberEncrypted,
                ),
                routingNumberLastFour:
                  movement.recipient.routingNumberLastFour,
                iban: decryptRecipientBankDetail(movement.recipient.ibanEncrypted),
                swiftBic: movement.recipient.swiftBic,
                bankAddress: movement.recipient.bankAddress,
                recipientAddress: movement.recipient.recipientAddress,
              }
            : null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}
