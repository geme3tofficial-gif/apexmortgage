import { Prisma } from "@/generated/prisma/client";
import { getAuthenticatedUserId } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const pageSize = 25;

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
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const parsedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsedPage)
    ? Math.max(1, Math.min(parsedPage, 10000))
    : 1;
  const searchTokens = search
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
  const matchingEmailUserIds =
    search.length >= 2
      ? (
          await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT id::text AS id
            FROM auth.users
            WHERE email ILIKE ${`%${search}%`}
            LIMIT 100
          `
        ).map(({ id }) => id)
      : [];
  const where: Prisma.AccountWhereInput = !search
    ? {}
    : uuidPattern.test(search)
      ? {
          OR: [{ id: { equals: search } }, { userId: { equals: search } }],
        }
      : search.includes("@")
        ? matchingEmailUserIds.length > 0
          ? { userId: { in: matchingEmailUserIds } }
          : { id: { equals: "00000000-0000-0000-0000-000000000000" } }
        : {
            AND: searchTokens.map((token) => ({
              OR: [
                { accountNumber: { contains: token } },
                { user: { firstName: { contains: token, mode: "insensitive" as const } } },
                { user: { lastName: { contains: token, mode: "insensitive" as const } } },
                { user: { loginId: { contains: token } } },
              ],
            })),
          };

  const [total, accounts] = await prisma.$transaction([
    prisma.account.count({ where }),
    prisma.account.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        userId: true,
        accountNumber: true,
        accountType: true,
        currency: true,
        balance: true,
        status: true,
        verificationStatus: true,
        transferAccess: true,
        transferSuspended: true,
        isDemo: true,
        updatedAt: true,
        user: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);
  const userIds = accounts.map((account) => account.userId);
  const emailRows =
    userIds.length > 0
    ? await prisma.$queryRaw<Array<{ id: string; email: string }>>`
        SELECT id::text AS id, email
        FROM auth.users
        WHERE id::text IN (${Prisma.join(userIds)})
      `
    : [];
  const emailByUserId = new Map(
    emailRows.map(({ id, email }) => [id, email]),
  );

  return Response.json(
    {
      accounts: accounts.map((account) => ({
        id: account.id,
        userId: account.userId,
      accountNumber: account.accountNumber,
        accountNumberLastFour: account.accountNumber.slice(-4),
        accountType: account.accountType,
        currency: account.currency.trim(),
        balance: account.balance.toString(),
        status: account.status,
        verificationStatus: account.verificationStatus,
        transferAccess: account.transferAccess,
        transferSuspended: account.transferSuspended,
        isDemo: account.isDemo,
        updatedAt: account.updatedAt.toISOString(),
        userName: `${account.user.firstName} ${account.user.lastName}`,
        userEmail: emailByUserId.get(account.userId) ?? null,
        user: account.user,
      })),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
