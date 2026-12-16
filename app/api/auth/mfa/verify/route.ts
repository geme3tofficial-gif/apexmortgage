import { AccountStatus, SecurityEventType } from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { readJsonObject, readString } from "@/lib/dashboard/request";
import { isMoneyMovementSchemaNotReady } from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const metadata = getRequestActivityMetadata(request);
  const body = await readJsonObject(request);
  const factorId = body ? readString(body, "factorId", 64) : null;
  const code = body ? readString(body, "code", 8, 6) : null;
  if (!factorId || !code || !/^\d{6}$/.test(code)) {
    return Response.json(
      { error: "Enter your authenticator factor and six-digit code." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return Response.json({ error: "Sign in again to continue." }, { status: 401 });
  }

  const userId = userData.user.id;
  const [profile, security, factorsResult] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.userSecurity.findUnique({
      where: { userId },
      select: { lockedAt: true, lastCountryCode: true },
    }),
    supabase.auth.mfa.listFactors(),
  ]);

  if (!profile) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the unlinked user session.", {
        cause: signOutError,
      });
    }
    return Response.json({ error: "This account is not ready for online access." }, { status: 403 });
  }

  if (security?.lockedAt) {
    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: SecurityEventType.LOGIN_LOCKED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "MFA sign-in blocked while account lock is active.",
      },
    });
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the locked user session.", {
        cause: signOutError,
      });
    }
    return Response.json(
      { error: "This account is locked. Contact support or an administrator." },
      { status: 423 },
    );
  }

  if (factorsResult.error) {
    throw new Error("Could not load authenticator factors.", {
      cause: factorsResult.error,
    });
  }

  const factor = factorsResult.data.totp.find(
    (item) => item.id === factorId && item.status === "verified",
  );
  if (!factor) {
    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: SecurityEventType.LOGIN_FAILED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Authenticator sign-in verification used an unavailable factor.",
      },
    });
    return Response.json(
      { error: "The authenticator factor is unavailable. Sign in again." },
      { status: 400 },
    );
  }

  const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });

  if (verifyError) {
    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: SecurityEventType.LOGIN_FAILED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Authenticator sign-in verification code was incorrect.",
      },
    });
    return Response.json(
      { error: "The authenticator code is incorrect. Try again." },
      { status: 401 },
    );
  }

  const countryChanged = Boolean(
    metadata.countryCode &&
      security?.lastCountryCode &&
      metadata.countryCode !== security.lastCountryCode,
  );
  await prisma.$transaction(async (transaction) => {
    await transaction.userSecurity.upsert({
      where: { userId },
      create: {
        userId,
        lastCountryCode: metadata.countryCode,
      },
      update: {
        failedLoginCount: 0,
        ...(metadata.countryCode ? { lastCountryCode: metadata.countryCode } : {}),
      },
    });
    if (countryChanged && metadata.countryCode) {
      await transaction.account.updateMany({
        where: {
          userId,
          status: { not: AccountStatus.CLOSED },
          transferSuspended: false,
        },
        data: {
          transferSuspended: true,
          transferSuspensionReason:
            "New-country sign-in requires administrator review.",
        },
      });
      await transaction.securityEvent.create({
        data: {
          userId,
          eventType: SecurityEventType.COUNTRY_CHANGE_FROZEN,
          ipAddress: metadata.ipAddress,
          ipSource: metadata.ipSource,
          countryCode: metadata.countryCode,
          userAgent: metadata.userAgent,
          summary: `New-country sign-in detected (${security?.lastCountryCode} to ${metadata.countryCode}); outgoing transfers restricted.`,
        },
      });
    }
    await transaction.securityEvent.create({
      data: {
        userId,
        eventType: SecurityEventType.LOGIN_SUCCEEDED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Password and authenticator sign-in succeeded.",
      },
    });
  });

  let branchStaffActive = false;
  try {
    const branchStaff = await prisma.branchStaff.findUnique({
      where: { userId },
      select: { isActive: true },
    });
    branchStaffActive = Boolean(branchStaff?.isActive);
  } catch (branchLookupError) {
    if (!isMoneyMovementSchemaNotReady(branchLookupError)) throw branchLookupError;
  }

  return Response.json(
    {
      success: true,
      ...(branchStaffActive ? { redirectTo: "/branch" } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
