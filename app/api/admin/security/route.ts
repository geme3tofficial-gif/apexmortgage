import { Prisma } from "@/generated/prisma/client";
import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

type EmailRow = { id: string; email: string };

export async function GET() {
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

  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  await prisma.securityEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });

  const [events, lockedUsers] = await prisma.$transaction([
    prisma.securityEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        userId: true,
        eventType: true,
        ipAddress: true,
        ipSource: true,
        countryCode: true,
        summary: true,
        createdAt: true,
      },
    }),
    prisma.userSecurity.findMany({
      where: { lockedAt: { not: null } },
      orderBy: { lockedAt: "desc" },
      take: 200,
      select: {
        userId: true,
        failedLoginCount: true,
        lockedAt: true,
        lockReason: true,
        lastCountryCode: true,
      },
    }),
  ]);
  const userIds = [
    ...new Set([
      ...events.flatMap((event) => (event.userId ? [event.userId] : [])),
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
        user: event.userId
          ? (profileById.get(event.userId) ?? null)
          : null,
      })),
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
