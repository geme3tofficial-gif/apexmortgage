import {
  AdminAuditAction,
  Prisma,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { isResendConfigured } from "@/lib/email/admin-adjustment";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedFields = new Set([
  "firstName",
  "lastName",
  "countryCode",
  "phoneNumber",
  "gender",
  "country",
  "state",
  "city",
  "address",
  "zipCode",
]);

type EmailRow = { email: string };

async function authorizeAdmin() {
  const actorUserId = await getAuthenticatedUserId();

  if (!actorUserId) {
    return null;
  }

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });

  return adminRole ? actorUserId : null;
}

export async function GET(
  _request: Request,
  context: RouteContext<"/api/admin/users/[userId]">,
) {
  const actorUserId = await authorizeAdmin();

  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const { userId } = await context.params;

  if (!uuidPattern.test(userId)) {
    return Response.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      countryCode: true,
      phoneNumber: true,
      dateOfBirth: true,
      gender: true,
      country: true,
      state: true,
      city: true,
      address: true,
      zipCode: true,
      createdAt: true,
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
          transferAccess: true,
          isDemo: true,
        },
      },
    },
  });

  if (!user) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  const [emailRows, security, auditLogs, adjustmentNotifications] = await Promise.all([
    prisma.$queryRaw<Array<EmailRow>>`
      SELECT email
      FROM auth.users
      WHERE id = ${userId}::uuid
      LIMIT 1
    `,
    prisma.userSecurity.findUnique({
      where: { userId },
      select: {
        failedLoginCount: true,
        lockedAt: true,
        lockReason: true,
        lastCountryCode: true,
      },
    }),
    prisma.adminAuditLog.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        action: true,
        changedFields: true,
        reason: true,
        createdAt: true,
      },
    }),
    prisma.adminAdjustmentNotification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        accountId: true,
        direction: true,
        amount: true,
        previousBalance: true,
        newBalance: true,
        reason: true,
        status: true,
        failureMessage: true,
        createdAt: true,
        account: { select: { accountNumber: true } },
      },
    }),
  ]);

  return Response.json(
    {
      user: {
        ...user,
        dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        accounts: user.accounts.map(
          ({
            accountNumber,
            balance,
            id,
            accountType,
            currency,
            status,
            verificationStatus,
            transferAccess,
            isDemo,
          }) => ({
            id,
            accountNumberLastFour: accountNumber.slice(-4),
            accountType,
            currency,
            balance: balance.toString(),
            status,
            verificationStatus,
            transferAccess,
            isDemo,
          }),
        ),
      },
      email: emailRows[0]?.email ?? null,
      security: {
        failedLoginCount: security?.failedLoginCount ?? 0,
        lockedAt: security?.lockedAt?.toISOString() ?? null,
        lockReason: security?.lockReason ?? null,
        lastCountryCode: security?.lastCountryCode ?? null,
      },
      auditLogs: auditLogs.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      emailConfigured: isResendConfigured(),
      adjustmentNotifications: adjustmentNotifications.map((entry) => ({
        id: entry.id,
        accountId: entry.accountId,
        accountNumberLastFour: entry.account.accountNumber.slice(-4),
        direction: entry.direction,
        amount: entry.amount.toString(),
        previousBalance: entry.previousBalance.toString(),
        newBalance: entry.newBalance.toString(),
        reason: entry.reason,
        status: entry.status,
        failureMessage: entry.failureMessage,
        createdAt: entry.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/users/[userId]">,
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await authorizeAdmin();

  if (!actorUserId) {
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

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const reason = payload.reason;

  if (
    typeof reason !== "string" ||
    reason.trim().length < 8 ||
    reason.trim().length > 500
  ) {
    return Response.json(
      { error: "A review reason of 8 to 500 characters is required." },
      { status: 400 },
    );
  }

  const suppliedFields = Object.keys(payload).filter((key) => key !== "reason");

  if (
    suppliedFields.length === 0 ||
    suppliedFields.some((field) => !allowedFields.has(field))
  ) {
    return Response.json(
      { error: "Provide at least one supported profile field." },
      { status: 400 },
    );
  }

  const updateData: Prisma.UserUpdateInput = {};
  const changedFields: string[] = [];

  for (const field of suppliedFields) {
    const value = payload[field];

    if (typeof value !== "string") {
      return Response.json(
        { error: `${field} must be a string.` },
        { status: 400 },
      );
    }

    const trimmed = value.trim();

    switch (field) {
      case "firstName":
      case "lastName":
        if (trimmed.length === 0 || trimmed.length > 100) {
          return Response.json(
            { error: `${field} must contain 1 to 100 characters.` },
            { status: 400 },
          );
        }
        updateData[field] = trimmed;
        break;
      case "countryCode":
        if (trimmed.length > 8) {
          return Response.json({ error: "Invalid country code." }, { status: 400 });
        }
        updateData.countryCode = trimmed || null;
        break;
      case "phoneNumber":
        if (trimmed.length > 32) {
          return Response.json({ error: "Invalid phone number." }, { status: 400 });
        }
        updateData.phoneNumber = trimmed || null;
        break;
      case "gender":
        if (trimmed && !["male", "female"].includes(trimmed.toLowerCase())) {
          return Response.json({ error: "Invalid gender value." }, { status: 400 });
        }
        updateData.gender = trimmed ? trimmed.toLowerCase() : null;
        break;
      case "country":
        if (trimmed.length > 100) {
          return Response.json({ error: "Country is too long." }, { status: 400 });
        }
        updateData.country = trimmed || null;
        break;
      case "state":
        if (trimmed.length > 100) {
          return Response.json({ error: "State is too long." }, { status: 400 });
        }
        updateData.state = trimmed || null;
        break;
      case "city":
        if (trimmed.length > 100) {
          return Response.json({ error: "City is too long." }, { status: 400 });
        }
        updateData.city = trimmed || null;
        break;
      case "address":
        if (trimmed.length > 255) {
          return Response.json({ error: "Address is too long." }, { status: 400 });
        }
        updateData.address = trimmed || null;
        break;
      case "zipCode":
        if (trimmed.length > 32) {
          return Response.json({ error: "Postal code is too long." }, { status: 400 });
        }
        updateData.zipCode = trimmed || null;
        break;
    }

    changedFields.push(field);
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existing) {
      return false;
    }

    await transaction.user.update({ where: { id: userId }, data: updateData });
    await transaction.adminAuditLog.create({
      data: {
        actorUserId,
        userId,
        action: AdminAuditAction.USER_PROFILE_UPDATED,
        previousValue: "PROFILE",
        newValue: "UPDATED",
        changedFields: changedFields.sort().join(","),
        reason: reason.trim(),
      },
    });

    return true;
  });

  if (!updated) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
