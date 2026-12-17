import { authorizeDashboardRequest, readJsonObject, readString } from "@/lib/dashboard/request";
import {
  customerNotificationSchemaNotReadyResponse,
  isCustomerNotificationSchemaNotReady,
} from "@/lib/customer-notifications";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  try {
    const [notifications, unreadCount] = await Promise.all([
      prisma.customerNotification.findMany({
        where: { userId: auth.userId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          title: true,
          message: true,
          readAt: true,
          createdAt: true,
          account: {
            select: {
              accountType: true,
              currency: true,
              accountNumber: true,
            },
          },
        },
      }),
      prisma.customerNotification.count({
        where: { userId: auth.userId, readAt: null },
      }),
    ]);

    return Response.json(
      {
        unreadCount,
        notifications: notifications.map((notification) => ({
          ...notification,
          createdAt: notification.createdAt.toISOString(),
          readAt: notification.readAt?.toISOString() ?? null,
          account: {
            accountType: notification.account.accountType,
            currency: notification.account.currency.trim(),
            accountNumberLastFour: notification.account.accountNumber.slice(-4),
          },
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isCustomerNotificationSchemaNotReady(error)) {
      return customerNotificationSchemaNotReadyResponse();
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid notification update." }, { status: 400 });
  }

  const markAllRead = body.markAllRead === true;
  if (markAllRead) {
    if (body.notificationId !== undefined) {
      return Response.json(
        { error: "Choose either one notification or mark all as read." },
        { status: 400 },
      );
    }

    try {
      const result = await prisma.customerNotification.updateMany({
        where: { userId: auth.userId, readAt: null },
        data: { readAt: new Date() },
      });
      return Response.json(
        { updated: result.count },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      if (isCustomerNotificationSchemaNotReady(error)) {
        return customerNotificationSchemaNotReadyResponse();
      }
      throw error;
    }
  }

  const notificationId = readString(body, "notificationId", 36);
  if (!notificationId || !uuidPattern.test(notificationId)) {
    return Response.json(
      { error: "Choose a notification or mark all notifications as read." },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.customerNotification.updateMany({
      where: {
        userId: auth.userId,
        readAt: null,
        id: notificationId,
      },
      data: { readAt: new Date() },
    });

    return Response.json(
      { updated: result.count },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isCustomerNotificationSchemaNotReady(error)) {
      return customerNotificationSchemaNotReadyResponse();
    }
    throw error;
  }
}
