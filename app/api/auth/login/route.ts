import { SecurityEventType } from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import {
  issueEmailMfaChallenge,
  type EmailMfaIssueResult,
} from "@/lib/security/email-mfa";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const lockedMessage =
  "This account is locked. Contact support or an administrator.";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
    select: { lockedAt: true },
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

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const sessionId = claimsData?.claims?.session_id;
  if (
    claimsError ||
    claimsData?.claims?.sub !== signedInUserId ||
    typeof sessionId !== "string" ||
    !uuidPattern.test(sessionId)
  ) {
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

  let issueResult: EmailMfaIssueResult;
  try {
    issueResult = await issueEmailMfaChallenge({
      sessionId,
      userId: signedInUserId,
      email,
    });
  } catch (error) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the incomplete user session.", {
        cause: signOutError,
      });
    }
    throw error;
  }

  if (issueResult !== "sent") {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the unverified user session.", {
        cause: signOutError,
      });
    }

    const messages = {
      rate_limited:
        "A verification code was sent recently. Wait a minute before signing in again.",
      not_configured: "Email sign-in verification is not configured.",
      schema_not_ready:
        "Email sign-in verification is unavailable until pending database migrations are applied.",
      delivery_failed: "Could not send a sign-in code. Please try again later.",
    } as const;

    return Response.json(
      { error: messages[issueResult] },
      {
        status: issueResult === "rate_limited" ? 429 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  return Response.json(
    { requiresEmailMfa: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
