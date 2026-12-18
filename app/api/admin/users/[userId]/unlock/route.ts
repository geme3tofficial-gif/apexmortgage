import { AdminAuditAction, SecurityEventType } from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/users/[userId]/unlock">,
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

  const { userId } = await context.params;
  const metadata = getRequestActivityMetadata(request);

  if (!uuidPattern.test(userId)) {
    return Response.json({ error: "Invalid user ID." }, { status: 400 });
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

  if (!isRecord(body) || typeof body.reason !== "string") {
    return Response.json({ error: "A reason is required." }, { status: 400 });
  }

  const reason = body.reason.trim();

  if (reason.length < 8 || reason.length > 500) {
    return Response.json(
      { error: "Provide a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const result = await prisma.$transaction(async (transaction) => {
    const security = await transaction.userSecurity.findUnique({
      where: { userId },
      select: { lockedAt: true, lockReason: true },
    });

    if (!security?.lockedAt) {
      return "not_locked";
    }

    if (
      security.lockReason === "ADMIN_LOGIN_REMOVED" ||
      security.lockReason === "ADMIN_ACCOUNTS_CLOSED"
    ) {
      return "removed";
    }

    await transaction.userSecurity.update({
      where: { userId },
      data: {
        failedLoginCount: 0,
        transactionPinFailedAttempts: 0,
        lockedAt: null,
        lockReason: null,
      },
    });
    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        userId,
        action: AdminAuditAction.USER_SECURITY_UNLOCKED,
        previousValue: security.lockReason?.slice(0, 32) ?? "LOCKED",
        newValue: "UNLOCKED",
        changedFields: "security lock",
        reason,
      },
    });
    await transaction.securityEvent.create({
      data: {
        userId,
        actorUserId,
        eventType: SecurityEventType.ADMIN_UNLOCKED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Administrator unlocked customer sign-in.",
      },
    });

    return "unlocked";
  });

  if (result === "removed") {
    return Response.json(
      { error: "This login identity was removed and cannot be unlocked." },
      { status: 409 },
    );
  }

  if (result === "not_locked") {
    return Response.json(
      { error: "This user is not currently locked." },
      { status: 409 },
    );
  }

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
