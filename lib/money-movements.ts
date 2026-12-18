import "server-only";

import { randomUUID } from "node:crypto";
import {
  AdminAuditAction,
  AccountStatus,
  ExternalTransferStatus,
  LedgerEntryDirection,
  LedgerTransactionType,
  MoneyMovementStatus,
  MoneyMovementType,
  Prisma,
  VerificationStatus,
} from "@/generated/prisma/client";
import type { Prisma as PrismaNamespace } from "@/generated/prisma/client";
import { createCustomerBalanceNotification } from "@/lib/customer-notifications";

export const maximumLedgerBalance = new Prisma.Decimal("99999999999999999.99");

export function isMoneyMovementSchemaNotReady(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

export function moneyMovementSchemaNotReadyResponse() {
  return Response.json(
    {
      error:
        "Money movement database tables are not installed. Apply pending migrations with npm run db:migrate:deploy.",
    },
    { status: 503 },
  );
}

export class MoneyMovementReviewError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MoneyMovementReviewError";
  }
}

export async function reviewMoneyMovement(
  transaction: PrismaNamespace.TransactionClient,
  movementId: string,
  adminUserId: string,
  decision: "APPROVE" | "REJECT" | "SUSPEND",
  reviewReason: string,
) {
  const movement = await transaction.moneyMovementRequest.findUnique({
    where: { id: movementId },
    include: {
      account: {
        select: {
          id: true,
          userId: true,
          accountNumber: true,
          balance: true,
          currency: true,
          isDemo: true,
          status: true,
          verificationStatus: true,
          transferAccess: true,
          transferSuspended: true,
        },
      },
      destinationAccount: {
        select: {
          id: true,
          userId: true,
          accountNumber: true,
          balance: true,
          currency: true,
          isDemo: true,
          status: true,
          verificationStatus: true,
          transferAccess: true,
          transferSuspended: true,
        },
      },
      branchCashAccount: {
        select: { id: true, balance: true, currency: true },
      },
      recipient: {
        select: {
          id: true,
          internalAccountId: true,
          rail: true,
          accountNumberEncrypted: true,
          routingNumberEncrypted: true,
          ibanEncrypted: true,
          swiftBic: true,
        },
      },
    },
  });

  if (!movement) {
    throw new MoneyMovementReviewError("The request was not found.", 404);
  }
  if (movement.status !== MoneyMovementStatus.PENDING) {
    throw new MoneyMovementReviewError(
      "This request has already been reviewed.",
      409,
    );
  }

  const reviewedAt = new Date();
  if (decision === "SUSPEND") {
    if (movement.rail) {
      if (!movement.ledgerTransactionId) {
        throw new MoneyMovementReviewError(
          "The reserved transfer ledger entry is missing.",
          409,
        );
      }
      await transaction.externalTransfer.updateMany({
        where: {
          ledgerTransactionId: movement.ledgerTransactionId,
          status: ExternalTransferStatus.PENDING,
        },
        data: { status: ExternalTransferStatus.SUSPENDED },
      });
    }
    const updated = await transaction.moneyMovementRequest.updateMany({
      where: { id: movement.id, status: MoneyMovementStatus.PENDING },
      data: {
        status: MoneyMovementStatus.SUSPENDED,
        reviewedByUserId: adminUserId,
        reviewedAt,
        reviewReason: reviewReason || null,
      },
    });
    if (updated.count !== 1) {
      throw new MoneyMovementReviewError(
        "This request has already been reviewed.",
        409,
      );
    }
    return { requestId: movement.id, status: MoneyMovementStatus.SUSPENDED };
  }

  if (decision === "REJECT") {
    if (movement.rail) {
      if (
        !movement.recipientId ||
        !movement.ledgerTransactionId ||
        movement.recipient?.internalAccountId !== null
      ) {
        throw new MoneyMovementReviewError(
          "The external beneficiary is no longer available.",
          409,
        );
      }
      const externalTransfer = await transaction.externalTransfer.findUnique({
        where: { ledgerTransactionId: movement.ledgerTransactionId },
        select: { id: true, status: true },
      });
      if (!externalTransfer || externalTransfer.status !== "PENDING") {
        throw new MoneyMovementReviewError(
          "The external transfer is no longer awaiting review.",
          409,
        );
      }

      const refundedBalance = movement.account.balance.add(movement.amount);
      if (refundedBalance.gt(maximumLedgerBalance)) {
        throw new MoneyMovementReviewError(
          "The refund would exceed the supported account balance.",
          409,
        );
      }
      const refund = await transaction.account.updateMany({
        where: { id: movement.account.id, balance: movement.account.balance },
        data: { balance: refundedBalance },
      });
      if (refund.count !== 1) {
        throw new MoneyMovementReviewError(
          "The account changed during refund. Refresh and retry.",
          409,
        );
      }
      const refundTransaction = await transaction.ledgerTransaction.create({
        data: {
          id: randomUUID(),
          type: LedgerTransactionType.EXTERNAL_TRANSFER_REFUND,
          adminActorUserId: adminUserId,
          reason: `Refund for rejected external transfer: ${reviewReason}`,
          entries: {
            create: {
              accountId: movement.account.id,
              direction: LedgerEntryDirection.CREDIT,
              amount: movement.amount,
            },
          },
        },
        select: { id: true },
      });
      await createCustomerBalanceNotification(transaction, {
        userId: movement.account.userId,
        accountId: movement.account.id,
        ledgerTransactionId: refundTransaction.id,
        accountNumberLastFour: movement.account.accountNumber.slice(-4),
        currency: movement.account.currency,
        direction: LedgerEntryDirection.CREDIT,
        amount: movement.amount,
        newBalance: refundedBalance,
        reason: `Refund for rejected external transfer: ${reviewReason}`,
      });
      await transaction.externalTransfer.update({
        where: { id: externalTransfer.id },
        data: { status: ExternalTransferStatus.FAILED },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          accountId: movement.account.id,
          userId: movement.account.userId,
          action: AdminAuditAction.ADMIN_BALANCE_ADJUSTMENT,
          previousValue: movement.account.balance.toString(),
          newValue: refundedBalance.toString(),
          changedFields: "balance",
          reason: `External transfer refund: ${reviewReason}`,
        },
      });
    }

    const updated = await transaction.moneyMovementRequest.updateMany({
      where: { id: movement.id, status: MoneyMovementStatus.PENDING },
      data: {
        status: MoneyMovementStatus.REJECTED,
        reviewedByUserId: adminUserId,
        reviewedAt,
        reviewReason,
      },
    });
    if (updated.count !== 1) {
      throw new MoneyMovementReviewError(
        "This request has already been reviewed.",
        409,
      );
    }
    return { requestId: movement.id, status: MoneyMovementStatus.REJECTED };
  }

  const amount = movement.amount;
  const account = movement.account;
  const accountIsEligible =
    !account.isDemo &&
    account.status === AccountStatus.ACTIVE &&
    account.verificationStatus === VerificationStatus.VERIFIED &&
    (movement.type === MoneyMovementType.WALLET_TRANSFER
      ? account.transferAccess && !account.transferSuspended
      : movement.type === MoneyMovementType.COUNTER_DEPOSIT ||
        !account.transferSuspended);

  if (!accountIsEligible || account.currency.trim() !== movement.currency.trim()) {
    throw new MoneyMovementReviewError(
      "The customer account is no longer eligible for this request.",
      409,
    );
  }

  if (movement.rail) {
    if (
      !movement.recipient ||
      movement.recipient.internalAccountId !== null ||
      !movement.rail ||
      movement.recipient.rail !== movement.rail ||
      (movement.rail === "ACH" &&
        (!movement.recipient.accountNumberEncrypted ||
          !movement.recipient.routingNumberEncrypted)) ||
      (movement.rail === "WIRE" &&
        (!movement.recipient.accountNumberEncrypted ||
          !movement.recipient.routingNumberEncrypted)) ||
      (movement.rail === "SWIFT" &&
        (!movement.recipient.ibanEncrypted || !movement.recipient.swiftBic))
    ) {
      throw new MoneyMovementReviewError(
        "The external beneficiary details are incomplete or changed.",
        409,
      );
    }
    if (reviewReason.length < 8) {
      throw new MoneyMovementReviewError(
        "Enter the external bank payment reference (at least 8 characters) after completing the payment.",
        400,
      );
    }
    if (!movement.ledgerTransactionId) {
      throw new MoneyMovementReviewError(
        "The reserved transfer ledger entry is missing.",
        409,
      );
    }

    const externalTransfer = await transaction.externalTransfer.findUnique({
      where: { ledgerTransactionId: movement.ledgerTransactionId },
      select: { id: true, status: true },
    });
    if (!externalTransfer || externalTransfer.status !== "PENDING") {
      throw new MoneyMovementReviewError(
        "The external transfer is no longer awaiting confirmation.",
        409,
      );
    }

    await transaction.externalTransfer.update({
      where: { id: externalTransfer.id },
      data: {
        status: ExternalTransferStatus.COMPLETED,
        externalReference: reviewReason,
      },
    });
    await transaction.ledgerTransaction.update({
      where: { id: movement.ledgerTransactionId },
      data: { adminActorUserId: adminUserId },
    });
    const updated = await transaction.moneyMovementRequest.updateMany({
      where: { id: movement.id, status: MoneyMovementStatus.PENDING },
      data: {
        status: MoneyMovementStatus.APPROVED,
        reviewedByUserId: adminUserId,
        reviewedAt,
        reviewReason,
      },
    });
    if (updated.count !== 1) {
      throw new MoneyMovementReviewError(
        "This request has already been reviewed.",
        409,
      );
    }
    return {
      requestId: movement.id,
      status: MoneyMovementStatus.APPROVED,
      transactionId: movement.ledgerTransactionId,
      externalTransferStatus: "COMPLETED",
    };
  }

  let ledgerType: LedgerTransactionType;
  let entries: Array<{
    accountId?: string;
    branchCashAccountId?: string;
    direction: LedgerEntryDirection;
    amount: Prisma.Decimal;
  }>;

  if (movement.type === MoneyMovementType.WALLET_TRANSFER) {
    const destination = movement.destinationAccount;
    if (
      !destination ||
      destination.id === account.id ||
      destination.isDemo ||
      destination.status !== AccountStatus.ACTIVE ||
      destination.verificationStatus !== VerificationStatus.VERIFIED ||
      !destination.transferAccess ||
      destination.transferSuspended ||
      destination.currency.trim() !== account.currency.trim() ||
      destination.currency.trim() !== movement.currency.trim()
    ) {
      throw new MoneyMovementReviewError(
        "The recipient account is no longer eligible for this request.",
        409,
      );
    }
    if (account.balance.lt(amount)) {
      throw new MoneyMovementReviewError(
        "The sending account no longer has sufficient funds.",
        409,
      );
    }
    const destinationBalance = destination.balance.add(amount);
    if (destinationBalance.gt(maximumLedgerBalance)) {
      throw new MoneyMovementReviewError(
        "The recipient account balance limit would be exceeded.",
        409,
      );
    }

    const debit = await transaction.account.updateMany({
      where: {
        id: account.id,
        balance: account.balance,
        isDemo: false,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        transferAccess: true,
        transferSuspended: false,
        currency: account.currency,
      },
      data: { balance: account.balance.sub(amount) },
    });
    if (debit.count !== 1) {
      throw new MoneyMovementReviewError(
        "The sending account changed during approval. Refresh and retry.",
        409,
      );
    }
    const credit = await transaction.account.updateMany({
      where: {
        id: destination.id,
        balance: destination.balance,
        isDemo: false,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        transferAccess: true,
        transferSuspended: false,
        currency: destination.currency,
      },
      data: { balance: destinationBalance },
    });
    if (credit.count !== 1) {
      throw new MoneyMovementReviewError(
        "The recipient account changed during approval. Refresh and retry.",
        409,
      );
    }

    ledgerType = LedgerTransactionType.INTERNAL_TRANSFER;
    entries = [
      {
        accountId: account.id,
        direction: LedgerEntryDirection.DEBIT,
        amount,
      },
      {
        accountId: destination.id,
        direction: LedgerEntryDirection.CREDIT,
        amount,
      },
    ];
  } else {
    const branch = movement.branchCashAccount;
    if (
      !branch ||
      branch.currency.trim() !== account.currency.trim() ||
      branch.currency.trim() !== movement.currency.trim()
    ) {
      throw new MoneyMovementReviewError(
        "The branch cash account is no longer eligible for this request.",
        409,
      );
    }

    const isDeposit = movement.type === MoneyMovementType.COUNTER_DEPOSIT;
    const accountBalance = isDeposit
      ? account.balance.add(amount)
      : account.balance.sub(amount);
    const branchBalance = isDeposit
      ? branch.balance.sub(amount)
      : branch.balance.add(amount);

    if (!isDeposit && account.balance.lt(amount)) {
      throw new MoneyMovementReviewError(
        "The customer account no longer has sufficient funds.",
        409,
      );
    }
    if (isDeposit && branch.balance.lt(amount)) {
      throw new MoneyMovementReviewError(
        "The branch cash account no longer has sufficient funds.",
        409,
      );
    }
    if (
      accountBalance.gt(maximumLedgerBalance) ||
      branchBalance.gt(maximumLedgerBalance)
    ) {
      throw new MoneyMovementReviewError(
        "The resulting balance exceeds the supported account limit.",
        409,
      );
    }

    const accountUpdate = await transaction.account.updateMany({
      where: {
        id: account.id,
        balance: account.balance,
        isDemo: false,
        status: AccountStatus.ACTIVE,
        verificationStatus: VerificationStatus.VERIFIED,
        ...(isDeposit ? {} : { transferSuspended: false }),
        currency: account.currency,
      },
      data: { balance: accountBalance },
    });
    if (accountUpdate.count !== 1) {
      throw new MoneyMovementReviewError(
        "The customer account changed during approval. Refresh and retry.",
        409,
      );
    }

    const branchUpdate = await transaction.branchCashAccount.updateMany({
      where: { id: branch.id, balance: branch.balance, currency: branch.currency },
      data: { balance: branchBalance },
    });
    if (branchUpdate.count !== 1) {
      throw new MoneyMovementReviewError(
        "The branch cash account changed during approval. Refresh and retry.",
        409,
      );
    }

    ledgerType = isDeposit
      ? LedgerTransactionType.COUNTER_DEPOSIT
      : LedgerTransactionType.COUNTER_WITHDRAWAL;
    entries = [
      {
        accountId: account.id,
        direction: isDeposit
          ? LedgerEntryDirection.CREDIT
          : LedgerEntryDirection.DEBIT,
        amount,
      },
      {
        branchCashAccountId: branch.id,
        direction: isDeposit
          ? LedgerEntryDirection.DEBIT
          : LedgerEntryDirection.CREDIT,
        amount,
      },
    ];
  }

  const ledgerTransaction = await transaction.ledgerTransaction.create({
    data: {
      id: randomUUID(),
      type: ledgerType,
      initiatedByUserId: movement.requestedByUserId ?? movement.branchStaffUserId,
      adminActorUserId: adminUserId,
      reason: movement.reason,
      entries: { create: entries },
    },
    select: { id: true },
  });
  const isDeposit = movement.type === MoneyMovementType.COUNTER_DEPOSIT;
  const accountBalance = isDeposit
    ? account.balance.add(amount)
    : account.balance.sub(amount);
  const accountDirection = isDeposit
    ? LedgerEntryDirection.CREDIT
    : LedgerEntryDirection.DEBIT;
  await createCustomerBalanceNotification(transaction, {
    userId: account.userId,
    accountId: account.id,
    ledgerTransactionId: ledgerTransaction.id,
    accountNumberLastFour: account.accountNumber.slice(-4),
    currency: account.currency,
    direction: accountDirection,
    amount,
    newBalance: accountBalance,
    reason: movement.reason,
  });
  if (movement.type === MoneyMovementType.WALLET_TRANSFER) {
    const destination = movement.destinationAccount;
    if (!destination) {
      throw new MoneyMovementReviewError(
        "The recipient account is no longer available.",
        409,
      );
    }
    await createCustomerBalanceNotification(transaction, {
      userId: destination.userId,
      accountId: destination.id,
      ledgerTransactionId: ledgerTransaction.id,
      accountNumberLastFour: destination.accountNumber.slice(-4),
      currency: destination.currency,
      direction: LedgerEntryDirection.CREDIT,
      amount,
      newBalance: destination.balance.add(amount),
      reason: movement.reason,
    });
  }
  const updated = await transaction.moneyMovementRequest.updateMany({
    where: { id: movement.id, status: MoneyMovementStatus.PENDING },
    data: {
      status: MoneyMovementStatus.APPROVED,
      reviewedByUserId: adminUserId,
      reviewedAt,
      reviewReason: reviewReason || null,
      ledgerTransactionId: ledgerTransaction.id,
    },
  });
  if (updated.count !== 1) {
    throw new MoneyMovementReviewError(
      "This request has already been reviewed.",
      409,
    );
  }

  return {
    requestId: movement.id,
    status: MoneyMovementStatus.APPROVED,
    transactionId: ledgerTransaction.id,
  };
}
