import {
  AdminAdjustmentEmailStatus,
  LedgerTransactionType,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { sendAdminAdjustmentNotification } from "@/lib/email/admin-adjustment";
import { isDemoModeEnabled } from "@/lib/security/demo-mode";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/adjustment-notifications/[notificationId]/retry">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  if (!isDemoModeEnabled()) {
    return Response.json(
      { error: "Demo adjustment notifications cannot be retried in production." },
      { status: 403 },
    );
  }

  const actorUserId = await getAuthenticatedUserId();

  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });

  if (!adminRole) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const { notificationId } = await context.params;

  if (!uuidPattern.test(notificationId)) {
    return Response.json(
      { error: "Invalid notification ID." },
      { status: 400 },
    );
  }

  const notification = await prisma.adminAdjustmentNotification.findUnique({
    where: { id: notificationId },
    select: {
      status: true,
      ledgerTransaction: {
        select: {
          type: true,
          entries: {
            select: { account: { select: { isDemo: true } } },
          },
        },
      },
    },
  });

  if (!notification) {
    return Response.json({ error: "Notification not found." }, { status: 404 });
  }

  if (
    notification.ledgerTransaction.type !== LedgerTransactionType.ADMIN_ADJUSTMENT ||
    notification.ledgerTransaction.entries.some(
      ({ account }) => !account || !account.isDemo,
    )
  ) {
    return Response.json(
      { error: "Only demo adjustment notifications can be retried." },
      { status: 403 },
    );
  }

  if (notification.status === AdminAdjustmentEmailStatus.SENT) {
    return Response.json({ status: AdminAdjustmentEmailStatus.SENT });
  }

  const result = await sendAdminAdjustmentNotification(notificationId);

  return Response.json(
    { status: result.status, error: result.error ?? null },
    {
      status:
        result.status === AdminAdjustmentEmailStatus.FAILED
          ? 502
          : result.status === AdminAdjustmentEmailStatus.SENDING
            ? 409
            : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
