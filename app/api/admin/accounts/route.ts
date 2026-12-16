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
  const parsedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsedPage)
    ? Math.max(1, Math.min(parsedPage, 10000))
    : 1;
  const where: Prisma.AccountWhereInput = search
    ? {
        OR: [
          { accountNumber: { contains: search } },
          { user: { firstName: { contains: search, mode: "insensitive" } } },
          { user: { lastName: { contains: search, mode: "insensitive" } } },
          { user: { loginId: { contains: search } } },
        ],
      }
    : {};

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

  return Response.json(
    {
      accounts: accounts.map((account) => ({
        id: account.id,
        userId: account.userId,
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
