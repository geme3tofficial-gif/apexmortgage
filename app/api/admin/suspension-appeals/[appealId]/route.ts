import {
  AdminAuditAction,
  SupportTicketStatus,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAppealStatus(value: unknown): value is SupportTicketStatus {
  return (
    value === SupportTicketStatus.OPEN ||
    value === SupportTicketStatus.IN_PROGRESS ||
    value === SupportTicketStatus.RESOLVED
  );
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/suspension-appeals/[appealId]">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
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

  const { appealId } = await context.params;
  if (!uuidPattern.test(appealId)) {
    return Response.json({ error: "Invalid appeal ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }
    throw error;
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Invalid appeal update." }, { status: 400 });
  }

  const status = body.status;
  const reasonValue = body.reason;
  if (
    !isAppealStatus(status) ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 500
  ) {
    return Response.json(
      { error: "Provide a valid appeal status and a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const current = await transaction.suspensionAppeal.findUnique({
      where: { id: appealId },
      select: { status: true, accountId: true, userId: true },
    });
    if (!current) return false;
    if (current.status === status) return true;

    const changed = await transaction.suspensionAppeal.updateMany({
      where: { id: appealId, status: current.status },
      data: { status },
    });
    if (changed.count !== 1) {
      throw new Error("The appeal changed during review. Refresh and retry.");
    }

    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        accountId: current.accountId,
        userId: current.userId,
        action: AdminAuditAction.SUSPENSION_APPEAL_STATUS_CHANGED,
        previousValue: current.status,
        newValue: status,
        reason: reasonValue.trim(),
      },
    });
    return true;
  });

  if (!updated) {
    return Response.json({ error: "Appeal not found." }, { status: 404 });
  }

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
