import "server-only";

import { AdminAdjustmentEmailStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { Resend } from "resend";

export function isResendConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
      process.env.RESEND_FROM_EMAIL?.trim(),
  );
}

export async function sendAdminAdjustmentNotification(
  notificationId: string,
): Promise<{
  status: AdminAdjustmentEmailStatus;
  error?: string;
}> {
  const notification = await prisma.adminAdjustmentNotification.findUnique({
    where: { id: notificationId },
    select: { status: true },
  });

  if (!notification) {
    throw new Error("Adjustment notification not found.");
  }

  if (notification.status === AdminAdjustmentEmailStatus.SENT) {
    return { status: AdminAdjustmentEmailStatus.SENT };
  }

  if (!isResendConfigured()) {
    const error = "Resend is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.";
    await prisma.adminAdjustmentNotification.update({
      where: { id: notificationId },
      data: {
        status: AdminAdjustmentEmailStatus.FAILED,
        failureMessage: error,
      },
    });
    return { status: AdminAdjustmentEmailStatus.FAILED, error };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();

  if (!apiKey || !from) {
    throw new Error("Resend configuration changed during notification delivery.");
  }

  const staleSendingCutoff = new Date(Date.now() - 10 * 60 * 1000);
  const claim = await prisma.adminAdjustmentNotification.updateMany({
    where: {
      id: notificationId,
      OR: [
        { status: AdminAdjustmentEmailStatus.PENDING },
        { status: AdminAdjustmentEmailStatus.FAILED },
        {
          status: AdminAdjustmentEmailStatus.SENDING,
          updatedAt: { lt: staleSendingCutoff },
        },
      ],
    },
    data: {
      status: AdminAdjustmentEmailStatus.SENDING,
      attemptCount: { increment: 1 },
      failureMessage: null,
    },
  });

  if (claim.count !== 1) {
    const current = await prisma.adminAdjustmentNotification.findUniqueOrThrow({
      where: { id: notificationId },
      select: { status: true },
    });
    return {
      status: current.status,
      ...(current.status === AdminAdjustmentEmailStatus.SENDING
        ? { error: "Email delivery is already in progress." }
        : {}),
    };
  }

  const details = await prisma.adminAdjustmentNotification.findUniqueOrThrow({
    where: { id: notificationId },
  });
  const resend = new Resend(apiKey);
  let providerError: string | null = null;

  try {
    const result = await resend.emails.send(
      {
        from,
        to: details.recipientEmail,
        subject: "Apex Mortgage account adjustment notice",
        text: [
          `Hello ${details.recipientFirstName},`,
          "",
          "An administrator made an adjustment to your demo account.",
          `Action: ${details.direction.toLowerCase()}`,
          `Amount: ${details.currency} ${details.amount.toFixed(2)}`,
          `Account: ending in ${details.accountNumberLastFour}`,
          `Previous balance: ${details.currency} ${details.previousBalance.toFixed(2)}`,
          `New balance: ${details.currency} ${details.newBalance.toFixed(2)}`,
          `Reason: ${details.reason}`,
          `Recorded: ${details.createdAt.toISOString()}`,
          "",
          "This is a demo account. No real funds were moved.",
          "If you do not recognize this change, contact Apex Mortgage support.",
        ].join("\n"),
      },
      {
        idempotencyKey: `admin-adjustment-${notificationId}-attempt-${details.attemptCount}`,
      },
    );

    if (result.error || !result.data?.id) {
      providerError =
        result.error?.message ??
        "Resend did not confirm delivery. Check the sender configuration and retry.";
    }
  } catch (error) {
    providerError =
      error instanceof Error
        ? error.message
        : "Resend request failed unexpectedly.";
  }

  if (providerError) {
    const message = providerError.slice(0, 500);
    await prisma.adminAdjustmentNotification.update({
      where: { id: notificationId },
      data: {
        status: AdminAdjustmentEmailStatus.FAILED,
        failureMessage: message,
      },
    });
    return {
      status: AdminAdjustmentEmailStatus.FAILED,
      error: "The balance change was saved, but its email was not sent. Retry the notification.",
    };
  }

  await prisma.adminAdjustmentNotification.update({
    where: { id: notificationId },
    data: {
      status: AdminAdjustmentEmailStatus.SENT,
      failureMessage: null,
      sentAt: new Date(),
    },
  });

  return { status: AdminAdjustmentEmailStatus.SENT };
}
