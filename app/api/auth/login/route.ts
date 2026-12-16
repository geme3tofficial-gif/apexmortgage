import { SecurityEventType } from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { isMoneyMovementSchemaNotReady } from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const lockedMessage =
  "This account is locked. Contact support or an administrator.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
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

  if (!isRecord(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const loginIdValue = body.loginId;
  const password = body.password;

  if (
    typeof loginIdValue !== "string" ||
    typeof password !== "string" ||
    !/^\d{10}$/.test(loginIdValue.trim()) ||
    password.length === 0 ||
    password.length > 1024
  ) {
    return Response.json(
      { error: "Enter your 10-digit User ID and password." },
      { status: 400 },
    );
  }

  const loginId = loginIdValue.trim();
  const metadata = getRequestActivityMetadata(request);
  await prisma.securityEvent.deleteMany({
    where: {
      createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    },
  });
  const profile = await prisma.user.findUnique({
    where: { loginId },
    select: { id: true },
  });
  const authUsers = profile
    ? await prisma.$queryRaw<Array<{ email: string | null }>>`
    SELECT email
    FROM auth.users
    WHERE id = ${profile.id}::uuid
    LIMIT 1
  `
    : [];
  const userId = profile?.id;
  const email = authUsers[0]?.email?.trim().toLowerCase();

  if (userId) {
    const security = await prisma.userSecurity.findUnique({
      where: { userId },
      select: { lockedAt: true },
    });

    if (security?.lockedAt) {
      await prisma.securityEvent.create({
        data: {
          userId,
          eventType: SecurityEventType.LOGIN_LOCKED,
          ipAddress: metadata.ipAddress,
          ipSource: metadata.ipSource,
          countryCode: metadata.countryCode,
          userAgent: metadata.userAgent,
          summary: "Sign-in blocked while account lock is active.",
        },
      });

      return Response.json({ error: lockedMessage }, { status: 423 });
    }
  }

  if (!email) {
    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: SecurityEventType.LOGIN_FAILED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Password sign-in failed for a User ID without a linked email.",
      },
    });

    return Response.json(
      { error: "Sign-in failed. Check your User ID and password and try again." },
      { status: 401 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: signInData, error: signInError } =
    await supabase.auth.signInWithPassword({ email, password });

  if (signInError) {
    const invalidCredentials = signInError.code === "invalid_credentials";
    let locked = false;

    if (userId) {
      locked = await prisma.$transaction(async (transaction) => {
        let shouldLock = false;

        if (invalidCredentials) {
          const state = await transaction.userSecurity.upsert({
            where: { userId },
            create: { userId, failedLoginCount: 1 },
            update: { failedLoginCount: { increment: 1 } },
            select: { failedLoginCount: true, lockedAt: true },
          });
          shouldLock = !state.lockedAt && state.failedLoginCount >= 3;

          if (shouldLock) {
            await transaction.userSecurity.update({
              where: { userId },
              data: {
                lockedAt: new Date(),
                lockReason: "FAILED_LOGIN_ATTEMPTS",
              },
            });
          }
        }

        await transaction.securityEvent.create({
          data: {
            userId,
            eventType: SecurityEventType.LOGIN_FAILED,
            ipAddress: metadata.ipAddress,
            ipSource: metadata.ipSource,
            countryCode: metadata.countryCode,
            userAgent: metadata.userAgent,
            summary: `Password sign-in failed (${signInError.code ?? "unknown error"}).`,
          },
        });

        if (shouldLock) {
          await transaction.securityEvent.create({
            data: {
              userId,
              eventType: SecurityEventType.LOGIN_LOCKED,
              ipAddress: metadata.ipAddress,
              ipSource: metadata.ipSource,
              countryCode: metadata.countryCode,
              userAgent: metadata.userAgent,
              summary: "Locked after three consecutive failed sign-ins.",
            },
          });
        }

        await transaction.securityEvent.deleteMany({
          where: {
            createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
          },
        });

        return shouldLock;
      });
    } else {
      await prisma.securityEvent.create({
        data: {
          eventType: SecurityEventType.LOGIN_FAILED,
          ipAddress: metadata.ipAddress,
          ipSource: metadata.ipSource,
          countryCode: metadata.countryCode,
          userAgent: metadata.userAgent,
          summary: "Password sign-in failed for an unrecognized account.",
        },
      });
    }

    if (locked) {
      return Response.json({ error: lockedMessage }, { status: 423 });
    }

    if (signInError.code === "email_not_confirmed") {
      return Response.json(
        {
          error:
            "Confirm your email address before signing in. Check your inbox for the confirmation link.",
        },
        { status: 401 },
      );
    }

    if (invalidCredentials) {
      return Response.json(
        { error: "Sign-in failed. Check your credentials and try again." },
        { status: 401 },
      );
    }

    if (signInError.status === 429) {
      return Response.json(
        { error: "Too many sign-in attempts. Please wait before trying again." },
        { status: 429 },
      );
    }

    return Response.json(
      { error: "Sign-in is temporarily unavailable. Please try again later." },
      { status: 503 },
    );
  }

  const signedInUserId = signInData.user?.id;

  if (!signedInUserId || signedInUserId !== userId) {
    await supabase.auth.signOut();
    return Response.json(
      { error: "This account is not ready for online access." },
      { status: 403 },
    );
  }

  const verifiedProfile = await prisma.user.findUnique({
    where: { id: signedInUserId },
    select: { id: true },
  });

  if (!verifiedProfile) {
    await supabase.auth.signOut();
    return Response.json(
      { error: "This account is not ready for online access." },
      { status: 403 },
    );
  }

  const currentSecurity = await prisma.userSecurity.findUnique({
    where: { userId: signedInUserId },
    select: { lockedAt: true, lastCountryCode: true },
  });

  if (currentSecurity?.lockedAt) {
    await prisma.securityEvent.create({
      data: {
        userId: signedInUserId,
        eventType: SecurityEventType.LOGIN_LOCKED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Sign-in blocked while account lock is active.",
      },
    });
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      throw new Error("Could not clear the blocked user session.", {
        cause: signOutError,
      });
    }

    return Response.json({ error: lockedMessage }, { status: 423 });
  }

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || claimsData?.claims?.sub !== signedInUserId) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the incomplete user session.", {
        cause: signOutError,
      });
    }

    return Response.json(
      { error: "Sign-in verification is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let branchStaff: { isActive: boolean } | null = null;
  try {
    branchStaff = await prisma.branchStaff.findUnique({
      where: { userId: signedInUserId },
      select: { isActive: true },
    });
  } catch (branchLookupError) {
    if (!isMoneyMovementSchemaNotReady(branchLookupError)) {
      throw branchLookupError;
    }
  }

  if (branchStaff) {
    if (!branchStaff.isActive) {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw new Error("Could not clear the disabled branch staff session.", {
          cause: signOutError,
        });
      }
      return Response.json(
        { error: "Branch staff access has been disabled. Contact an administrator." },
        { status: 403 },
      );
    }

    const countryChanged = Boolean(
      metadata.countryCode &&
        currentSecurity?.lastCountryCode &&
        metadata.countryCode !== currentSecurity.lastCountryCode,
    );
    await prisma.$transaction(async (transaction) => {
      await transaction.userSecurity.upsert({
        where: { userId: signedInUserId },
        create: {
          userId: signedInUserId,
          lastCountryCode: metadata.countryCode,
        },
        update: {
          failedLoginCount: 0,
          ...(metadata.countryCode
            ? { lastCountryCode: metadata.countryCode }
            : {}),
        },
      });
      if (countryChanged && metadata.countryCode) {
        await transaction.account.updateMany({
          where: {
            userId: signedInUserId,
            status: { not: "CLOSED" },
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
            userId: signedInUserId,
            eventType: SecurityEventType.COUNTRY_CHANGE_FROZEN,
            ipAddress: metadata.ipAddress,
            ipSource: metadata.ipSource,
            countryCode: metadata.countryCode,
            userAgent: metadata.userAgent,
            summary: `New-country sign-in detected (${currentSecurity?.lastCountryCode} to ${metadata.countryCode}); outgoing transfers restricted.`,
          },
        });
      }
      await transaction.securityEvent.create({
        data: {
          userId: signedInUserId,
          eventType: SecurityEventType.LOGIN_SUCCEEDED,
          ipAddress: metadata.ipAddress,
          ipSource: metadata.ipSource,
          countryCode: metadata.countryCode,
          userAgent: metadata.userAgent,
          summary: "Branch staff password sign-in succeeded.",
        },
      });
    });

    return Response.json(
      { authenticated: true, redirectTo: "/branch" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const [{ data: assurance, error: assuranceError }, { data: factors, error: factorsError }] =
    await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ]);

  if (assuranceError || factorsError) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the unverified user session.", {
        cause: signOutError,
      });
    }
    return Response.json(
      { error: "Sign-in verification is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const verifiedTotpFactor = factors.totp.find(
    (factor) => factor.status === "verified",
  );

  if (!verifiedTotpFactor) {
    return Response.json(
      { requiresMfaSetup: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (
    assurance.currentLevel === "aal1" &&
    assurance.nextLevel === "aal2"
  ) {
    return Response.json(
      { requiresMfa: true, factorId: verifiedTotpFactor.id },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (assurance.currentLevel !== "aal2") {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the incomplete user session.", {
        cause: signOutError,
      });
    }
    return Response.json(
      { error: "Sign-in verification is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { authenticated: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
