import "server-only";

import { AdminAdjustmentEmailStatus } from "@/generated/prisma/client";
import { getResendClient } from "@/lib/email/resend";
import { prisma } from "@/lib/prisma";

export { isResendConfigured } from "@/lib/email/resend";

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

  const emailClient = getResendClient();

  if (!emailClient) {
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
    include: { account: { select: { isDemo: true } } },
  });
  const { client: resend, from } = emailClient;
  let providerError: string | null = null;

  try {
    const result = await resend.emails.send(
      {
        from,
        to: details.recipientEmail,
        subject: "Apex Mortgage account balance update",
        text: [
          `Hello ${details.recipientFirstName},`,
          "",
          `An administrator recorded a balance adjustment to your ${details.account.isDemo ? "demo " : ""}account.`,
          `Action: ${details.direction.toLowerCase()}`,
          `Amount: ${details.currency} ${details.amount.toFixed(2)}`,
          `Account: ending in ${details.accountNumberLastFour}`,
          `Previous balance: ${details.currency} ${details.previousBalance.toFixed(2)}`,
          `New balance: ${details.currency} ${details.newBalance.toFixed(2)}`,
          `Description: ${details.reason}`,
          `Recorded: ${details.createdAt.toISOString()}`,
          "",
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
