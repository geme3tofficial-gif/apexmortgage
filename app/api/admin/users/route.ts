import { Prisma } from "@/generated/prisma/client";
import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

type UserEmailRow = { id: string; email: string };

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

  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const parsedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsedPage)
    ? Math.max(1, Math.min(parsedPage, 10000))
    : 1;
  const pageSize = 25;

  let emailUserIds: string[] = [];

  if (search) {
    const matchingEmails = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id
      FROM auth.users
      WHERE email ILIKE ${`%${search}%`}
      LIMIT 100
    `;
    emailUserIds = matchingEmails.map(({ id }) => id);
  }

  const where: Prisma.UserWhereInput = search
    ? {
        OR: [
          { firstName: { contains: search, mode: "insensitive" } },
          { lastName: { contains: search, mode: "insensitive" } },
          ...(emailUserIds.length > 0 ? [{ id: { in: emailUserIds } }] : []),
        ],
      }
    : {};

  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        country: true,
        city: true,
        updatedAt: true,
        accounts: {
          select: {
            id: true,
            accountNumber: true,
            accountType: true,
            currency: true,
            balance: true,
            status: true,
            verificationStatus: true,
            isDemo: true,
          },
        },
      },
    }),
  ]);
  const userIds = users.map(({ id }) => id);
  const emails: UserEmailRow[] =
    userIds.length > 0
      ? await prisma.$queryRaw<Array<UserEmailRow>>`
          SELECT id::text AS id, email
          FROM auth.users
          WHERE id::text IN (${Prisma.join(userIds)})
        `
      : [];
  const emailById = new Map(emails.map(({ id, email }) => [id, email]));
  const securityStates =
    userIds.length > 0
      ? await prisma.userSecurity.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true, lockedAt: true, lockReason: true },
        })
      : [];
  const securityById = new Map(
    securityStates.map((security) => [security.userId, security]),
  );

  return Response.json(
    {
      users: users.map((user) => {
        const security = securityById.get(user.id);

        return {
          id: user.id,
          email: emailById.get(user.id) ?? null,
          firstName: user.firstName,
          lastName: user.lastName,
          country: user.country,
          city: user.city,
          updatedAt: user.updatedAt.toISOString(),
          locked: Boolean(security?.lockedAt),
          lockReason: security?.lockReason ?? null,
          accounts: user.accounts.map((account) => ({
            id: account.id,
            accountNumberLastFour: account.accountNumber.slice(-4),
            accountType: account.accountType,
            currency: account.currency,
            balance: account.balance.toString(),
            status: account.status,
            verificationStatus: account.verificationStatus,
            isDemo: account.isDemo,
          })),
        };
      }),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
