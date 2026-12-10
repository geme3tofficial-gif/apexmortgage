import {
  AccountStatus,
  AdminAuditAction,
  Prisma,
  SecurityEventType,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import {
  sendAdminUserActionNotice,
  type AdminUserAction,
} from "@/lib/email/admin-user-action";
import { prisma } from "@/lib/prisma";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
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
      loginId: true,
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
      profileImagePath: true,
      createdAt: true,
      updatedAt: true,
      accounts: {
        select: {
          id: true,
          accountNumber: true,
          accountType: true,
          currency: true,
          balance: true,
          spendingLimit: true,
          rewardPoints: true,
          homeLoanBalance: true,
          cashCardBalance: true,
          autoLoanBalance: true,
          spent: true,
          percentUsage: true,
          status: true,
          statusReason: true,
          verificationStatus: true,
          transferAccess: true,
          verificationDocumentPath: true,
          isDemo: true,
          createdAt: true,
          updatedAt: true,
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

  const { profileImagePath, ...userDetails } = user;

  return Response.json(
    {
      user: {
        ...userDetails,
        dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        profileImageOnFile: Boolean(profileImagePath),
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        accounts: user.accounts.map(
          ({
            accountNumber,
            balance,
            id,
            accountType,
            currency,
            spendingLimit,
            rewardPoints,
            homeLoanBalance,
            cashCardBalance,
            autoLoanBalance,
            spent,
            percentUsage,
            status,
            statusReason,
            verificationStatus,
            transferAccess,
            verificationDocumentPath,
            isDemo,
            createdAt,
            updatedAt,
          }) => ({
            id,
            accountNumber,
            accountType,
            currency,
            balance: balance.toString(),
            spendingLimit: spendingLimit?.toString() ?? null,
            rewardPoints: rewardPoints.toString(),
            homeLoanBalance: homeLoanBalance.toString(),
            cashCardBalance: cashCardBalance.toString(),
            autoLoanBalance: autoLoanBalance.toString(),
            spent: spent.toString(),
            percentUsage: percentUsage?.toString() ?? null,
            status,
            statusReason,
            verificationStatus,
            transferAccess,
            hasVerificationDocument: Boolean(verificationDocumentPath),
            isDemo,
            createdAt: createdAt.toISOString(),
            updatedAt: updatedAt.toISOString(),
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
      supabaseAdminConfigured: isSupabaseAdminConfigured(),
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

export async function DELETE(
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

  if (actorUserId === userId) {
    return Response.json(
      { error: "Administrators cannot remove their own account." },
      { status: 409 },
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

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const action = payload.action;
  const reason = payload.reason;
  const confirmation = payload.confirmation;
  const actionDetails: Record<
    AdminUserAction,
    { confirmation: string; auditAction: AdminAuditAction; newValue: string }
  > = {
    deactivate: {
      confirmation: "DEACTIVATE",
      auditAction: AdminAuditAction.USER_ACCESS_DEACTIVATED,
      newValue: "DEACTIVATED",
    },
    remove_login: {
      confirmation: "REMOVE LOGIN",
      auditAction: AdminAuditAction.USER_LOGIN_REMOVED,
      newValue: "LOGIN REMOVED",
    },
    close_accounts: {
      confirmation: "CLOSE ACCOUNTS",
      auditAction: AdminAuditAction.USER_ACCOUNTS_CLOSED,
      newValue: "ACCOUNTS CLOSED",
    },
  };

  if (
    action !== "deactivate" &&
    action !== "remove_login" &&
    action !== "close_accounts"
  ) {
    return Response.json({ error: "Choose a supported account action." }, { status: 400 });
  }

  const selectedAction: AdminUserAction = action;
  const selectedDetails = actionDetails[selectedAction];

  if (
    typeof reason !== "string" ||
    reason.trim().length < 8 ||
    reason.trim().length > 500
  ) {
    return Response.json(
      { error: "A reason of 8 to 500 characters is required." },
      { status: 400 },
    );
  }

  if (confirmation !== selectedDetails.confirmation) {
    return Response.json(
      { error: `Type ${selectedDetails.confirmation} to confirm this action.` },
      { status: 400 },
    );
  }

  const [targetUser, targetAdmin, emailRows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    }),
    prisma.adminRole.findUnique({
      where: { userId },
      select: { userId: true },
    }),
    prisma.$queryRaw<Array<EmailRow>>`
      SELECT email
      FROM auth.users
      WHERE id = ${userId}::uuid
      LIMIT 1
    `,
  ]);

  if (!targetUser) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  if (targetAdmin) {
    return Response.json(
      { error: "Administrator accounts cannot be removed here." },
      { status: 409 },
    );
  }

  if (!emailRows[0]?.email) {
    return Response.json(
      { error: "This user has no email address for the required notice." },
      { status: 409 },
    );
  }

  if (!isResendConfigured()) {
    return Response.json(
      { error: "Configure email delivery before applying account actions." },
      { status: 503 },
    );
  }

  if (selectedAction !== "deactivate" && !isSupabaseAdminConfigured()) {
    return Response.json(
      {
        error:
          "Configure SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY before removing a login.",
      },
      { status: 503 },
    );
  }

  let supabaseAdmin: ReturnType<typeof createSupabaseAdminClient> | null = null;

  if (selectedAction !== "deactivate") {
    try {
      supabaseAdmin = createSupabaseAdminClient();
    } catch {
      return Response.json(
        { error: "Could not initialize the Supabase admin client." },
        { status: 503 },
      );
    }
  }

  const notice = await sendAdminUserActionNotice(
    userId,
    emailRows[0].email,
    selectedAction,
  );

  if (!notice.sent) {
    return Response.json(
      {
        error: `The user was not changed because the notice could not be sent. ${notice.error ?? "Email delivery failed."}`,
      },
      { status: 502 },
    );
  }

  const lockReasonByAction: Record<AdminUserAction, string> = {
    deactivate: "ADMIN_DEACTIVATED",
    remove_login: "ADMIN_LOGIN_REMOVED",
    close_accounts: "ADMIN_ACCOUNTS_CLOSED",
  };

  let updated: boolean;

  try {
    updated = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!existing) {
        return false;
      }

      const previousSecurity = await transaction.userSecurity.findUnique({
        where: { userId },
        select: { lockReason: true },
      });

      await transaction.userSecurity.upsert({
        where: { userId },
        create: {
          userId,
          failedLoginCount: 0,
          lockedAt: new Date(),
          lockReason: lockReasonByAction[selectedAction],
        },
        update: {
          lockedAt: new Date(),
          lockReason: lockReasonByAction[selectedAction],
        },
      });

      if (selectedAction === "close_accounts") {
        await transaction.account.updateMany({
          where: { userId },
          data: {
            status: AccountStatus.CLOSED,
            statusReason: "Closed by administrator.",
            transferAccess: false,
          },
        });
      }

      await transaction.user.update({
        where: { id: userId },
        data: { updatedAt: new Date() },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorUserId,
          userId,
          action: selectedDetails.auditAction,
          previousValue: previousSecurity?.lockReason?.slice(0, 32) ?? "UNLOCKED",
          newValue: selectedDetails.newValue,
          changedFields:
            selectedAction === "close_accounts"
              ? "sign-in, account status, transfer access"
              : "sign-in access",
          reason: reason.trim(),
        },
      });
      await transaction.securityEvent.create({
        data: {
          userId,
          actorUserId,
          eventType: SecurityEventType.LOGIN_LOCKED,
          summary:
            selectedAction === "deactivate"
              ? "Administrator deactivated customer sign-in."
              : "Administrator removed customer online access.",
        },
      });

      return true;
    });
  } catch {
    return Response.json(
      {
        error:
          "The user was notified, but the account action could not be recorded. No database changes were committed.",
        notificationSent: true,
      },
      { status: 500 },
    );
  }

  if (!updated) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  if (supabaseAdmin) {
    try {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);

      if (error) {
        return Response.json(
          {
            error:
              "Access was blocked and the user was notified, but Supabase could not remove the login. Contact support before retrying.",
            notificationSent: true,
          },
          { status: 502 },
        );
      }
    } catch {
      return Response.json(
        {
          error:
            "Access was blocked and the user was notified, but Supabase could not remove the login. Contact support before retrying.",
          notificationSent: true,
        },
        { status: 502 },
      );
    }
  }

  return Response.json(
    { success: true, action: selectedAction, notificationSent: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
