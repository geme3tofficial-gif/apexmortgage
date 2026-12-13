import { Prisma, SecurityEventType } from "@/generated/prisma/client";
import {
  getAuthenticatedUserId,
  isSameOriginRequest,
} from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";

type EmailRow = { id: string; email: string };
const maxDeleteCount = 500;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pageSize = 100;

export async function GET(request: Request) {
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

  const cursor = new URL(request.url).searchParams.get("cursor");

  if (cursor && !uuidPattern.test(cursor)) {
    return Response.json({ error: "Invalid activity cursor." }, { status: 400 });
  }

  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  await prisma.securityEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });

  const [eventRows, lockedUsers] = await prisma.$transaction([
    prisma.securityEvent.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        userId: true,
        actorUserId: true,
        eventType: true,
        ipAddress: true,
        ipSource: true,
        countryCode: true,
        userAgent: true,
        summary: true,
        createdAt: true,
      },
    }),
    prisma.userSecurity.findMany({
      where: { lockedAt: { not: null } },
      orderBy: { lockedAt: "desc" },
      select: {
        userId: true,
        failedLoginCount: true,
        lockedAt: true,
        lockReason: true,
        lastCountryCode: true,
      },
    }),
  ]);
  const hasMoreEvents = eventRows.length > pageSize;
  const events = eventRows.slice(0, pageSize);
  const nextCursor = hasMoreEvents ? events.at(-1)?.id ?? null : null;
  const userIds = [
    ...new Set([
      ...events.flatMap((event) =>
        [event.userId, event.actorUserId].filter(
          (id): id is string => id !== null,
        ),
      ),
      ...lockedUsers.map((user) => user.userId),
    ]),
  ];
  const [profiles, emailRows] =
    userIds.length > 0
      ? await Promise.all([
          prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true },
          }),
          prisma.$queryRaw<Array<EmailRow>>`
            SELECT id::text AS id, email
            FROM auth.users
            WHERE id::text IN (${Prisma.join(userIds)})
          `,
        ])
      : [[], []];
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const emailById = new Map(emailRows.map(({ id, email }) => [id, email]));

  return Response.json(
    {
      events: events.map((event) => ({
        ...event,
        createdAt: event.createdAt.toISOString(),
        email: event.userId ? (emailById.get(event.userId) ?? null) : null,
        actorEmail: event.actorUserId
          ? (emailById.get(event.actorUserId) ?? null)
          : null,
        user: event.userId
          ? (profileById.get(event.userId) ?? null)
          : null,
      })),
      nextCursor,
      lockedUsers: lockedUsers.map((locked) => ({
        ...locked,
        lockedAt: locked.lockedAt?.toISOString() ?? null,
        email: emailById.get(locked.userId) ?? null,
        user: profileById.get(locked.userId) ?? null,
      })),
      retentionDays: 30,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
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

  let body: unknown;

  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    throw error;
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("eventIds" in body) ||
    !Array.isArray(body.eventIds) ||
    !body.eventIds.every((id) => typeof id === "string" && uuidPattern.test(id)) ||
    !("reason" in body) ||
    typeof body.reason !== "string"
  ) {
    return Response.json(
      { error: "Select security events and provide a reason." },
      { status: 400 },
    );
  }

  const eventIds = [...new Set(body.eventIds)];
  const reason = body.reason.trim();

  if (eventIds.length === 0 || eventIds.length > maxDeleteCount) {
    return Response.json(
      { error: `Select between 1 and ${maxDeleteCount} events.` },
      { status: 400 },
    );
  }

  if (reason.length < 8 || reason.length > 500) {
    return Response.json(
      { error: "Provide a reason of 8 to 500 characters." },
      { status: 400 },
    );
  }

  const metadata = getRequestActivityMetadata(request);
  const result = await prisma.$transaction(async (transaction) => {
    const selectedEvents = await transaction.securityEvent.findMany({
      where: { id: { in: eventIds } },
      select: { id: true, eventType: true },
    });

    if (selectedEvents.length !== eventIds.length) {
      return "not_found";
    }

    if (
      selectedEvents.some(
        (event) =>
          event.eventType === SecurityEventType.SECURITY_EVENTS_DELETED,
      )
    ) {
      return "protected";
    }

    await transaction.securityEvent.deleteMany({
      where: { id: { in: eventIds } },
    });
    await transaction.securityEvent.create({
      data: {
        actorUserId,
        eventType: SecurityEventType.SECURITY_EVENTS_DELETED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: `Administrator deleted ${eventIds.length} security event(s). Reason: ${reason.slice(0, 170)}`,
      },
    });

    return "deleted";
  });

  if (result === "not_found") {
    return Response.json(
      { error: "One or more selected events no longer exist. Refresh and retry." },
      { status: 409 },
    );
  }

  if (result === "protected") {
    return Response.json(
      { error: "Security-log deletion audit events cannot be deleted." },
      { status: 409 },
    );
  }

  return Response.json(
    { success: true, deletedCount: eventIds.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
