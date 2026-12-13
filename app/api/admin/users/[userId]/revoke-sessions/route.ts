import { AdminAuditAction, SecurityEventType } from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/users/[userId]/revoke-sessions">,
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

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });

  if (!user) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  if (!isSupabaseAdminConfigured()) {
    return Response.json(
      { error: "Session revocation is not configured on the server." },
      { status: 503 },
    );
  }

  const supabase = createSupabaseAdminClient();
  const { error: revokeError } = await supabase.auth.admin.signOut(
    userId,
    "global",
  );

  if (revokeError) {
    return Response.json(
      { error: "Could not revoke the user's active sessions." },
      { status: 502 },
    );
  }

  const metadata = getRequestActivityMetadata(request);
  await prisma.$transaction([
    prisma.adminAuditLog.create({
      data: {
        actorUserId,
        userId,
        action: AdminAuditAction.USER_SESSIONS_REVOKED,
        previousValue: "ACTIVE",
        newValue: "REVOKED",
        changedFields: "active sessions",
        reason,
      },
    }),
    prisma.securityEvent.create({
      data: {
        userId,
        actorUserId,
        eventType: SecurityEventType.ADMIN_SESSIONS_REVOKED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: `Administrator revoked customer sessions. Reason: ${reason.slice(0, 180)}`,
      },
    }),
  ]);

  return Response.json(
    { success: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
