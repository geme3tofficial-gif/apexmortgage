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

  const transactions = await prisma.ledgerTransaction.findMany({
    where: { entries: { some: { account: { isDemo: true } } } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      initiatedByUserId: true,
      adminActorUserId: true,
      reason: true,
      createdAt: true,
      adjustmentNotification: {
        select: {
          id: true,
          status: true,
          failureMessage: true,
        },
      },
      entries: {
        where: { account: { isDemo: true } },
        select: {
          direction: true,
          amount: true,
          account: {
            select: {
              id: true,
              accountNumber: true,
              currency: true,
              balance: true,
              userId: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      },
    },
  });

  const userIds = [
    ...new Set(
      transactions.flatMap((transaction) => [
        transaction.initiatedByUserId,
        transaction.adminActorUserId,
        ...transaction.entries.map((entry) => entry.account.userId),
      ]).filter((id): id is string => Boolean(id)),
    ),
  ];
  const emailRows: EmailRow[] =
    userIds.length > 0
      ? await prisma.$queryRaw<Array<EmailRow>>`
          SELECT id::text AS id, email
          FROM auth.users
          WHERE id::text IN (${Prisma.join(userIds)})
        `
      : [];
  const emailById = new Map(emailRows.map(({ id, email }) => [id, email]));

  return Response.json(
    {
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        initiatedByEmail: transaction.initiatedByUserId
          ? (emailById.get(transaction.initiatedByUserId) ?? null)
          : null,
        adminActorEmail: transaction.adminActorUserId
          ? (emailById.get(transaction.adminActorUserId) ?? null)
          : null,
        reason: transaction.reason,
        createdAt: transaction.createdAt.toISOString(),
        notification: transaction.adjustmentNotification,
        entries: transaction.entries.map((entry) => ({
          direction: entry.direction,
          amount: entry.amount.toString(),
          accountId: entry.account.id,
          accountNumberLastFour: entry.account.accountNumber.slice(-4),
          currency: entry.account.currency,
          balance: entry.account.balance.toString(),
          userName: `${entry.account.user.firstName} ${entry.account.user.lastName}`,
          userEmail: emailById.get(entry.account.userId) ?? null,
        })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
