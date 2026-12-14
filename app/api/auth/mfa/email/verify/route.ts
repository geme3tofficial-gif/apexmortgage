import {
  AccountStatus,
  SecurityEventType,
} from "@/generated/prisma/client";
import { getAuthenticatedSession, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import {
  emailMfaMaximumAttempts,
  getEmailMfaSecret,
  isEmailMfaCodeValid,
} from "@/lib/security/email-mfa";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

  if (!isRecord(body) || typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) {
    return Response.json(
      { error: "Enter the six-digit code sent to your email." },
      { status: 400 },
    );
  }

  const session = await getAuthenticatedSession();
  if (!session?.sessionId) {
    return Response.json(
      { error: "Sign in again to request a verification code." },
      { status: 401 },
    );
  }
  const sessionId = session.sessionId;

  const [profile, security, challenge] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true },
    }),
    prisma.userSecurity.findUnique({
      where: { userId: session.userId },
      select: { lockedAt: true },
    }),
    prisma.emailMfaChallenge.findUnique({
      where: { sessionId },
    }),
  ]);

  if (!profile || !challenge || challenge.userId !== session.userId) {
    return Response.json(
      { error: "Sign in again to request a verification code." },
      { status: 401 },
    );
  }

  if (security?.lockedAt) {
    return Response.json(
      { error: "This account is locked. Contact support or an administrator." },
      { status: 423 },
    );
  }

  if (challenge.verifiedAt) {
    return Response.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = new Date();
  if (challenge.expiresAt <= now) {
    return Response.json(
      { error: "This verification code has expired. Sign in again for a new code." },
      { status: 410 },
    );
  }

  if (challenge.attemptCount >= emailMfaMaximumAttempts) {
    return Response.json(
      { error: "Too many incorrect codes. Sign in again for a new code." },
      { status: 429 },
    );
  }

  const secret = getEmailMfaSecret();
  if (!secret) {
    return Response.json(
      { error: "Email sign-in verification is not configured." },
      { status: 503 },
    );
  }

  const metadata = getRequestActivityMetadata(request);
  if (
    !isEmailMfaCodeValid(
      session.sessionId,
      body.code,
      challenge.codeHash,
      secret,
    )
  ) {
    const updated = await prisma.emailMfaChallenge.updateMany({
      where: {
        sessionId,
        userId: session.userId,
        attemptCount: challenge.attemptCount,
        verifiedAt: null,
        expiresAt: { gt: now },
      },
      data: { attemptCount: { increment: 1 } },
    });

    if (updated.count === 0) {
      const current = await prisma.emailMfaChallenge.findUnique({
        where: { sessionId },
        select: { attemptCount: true },
      });

      return Response.json(
        {
          error:
            current && current.attemptCount >= emailMfaMaximumAttempts
              ? "Too many incorrect codes. Sign in again for a new code."
              : "The code could not be verified. Try again.",
        },
        { status: current && current.attemptCount >= emailMfaMaximumAttempts ? 429 : 409 },
      );
    }

    await prisma.securityEvent.create({
      data: {
        userId: session.userId,
        eventType: SecurityEventType.LOGIN_FAILED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Email sign-in verification code was incorrect.",
      },
    });

    return Response.json(
      {
        error:
          challenge.attemptCount + 1 >= emailMfaMaximumAttempts
            ? "Too many incorrect codes. Sign in again for a new code."
            : "That code is incorrect. Check your email and try again.",
      },
      {
        status:
          challenge.attemptCount + 1 >= emailMfaMaximumAttempts ? 429 : 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const result = await prisma.$transaction(async (transaction) => {
    const currentSecurity = await transaction.userSecurity.findUnique({
      where: { userId: session.userId },
      select: { lockedAt: true, lastCountryCode: true },
    });

    if (currentSecurity?.lockedAt) {
      return { status: "locked" as const };
    }

    const verified = await transaction.emailMfaChallenge.updateMany({
      where: {
        sessionId,
        userId: session.userId,
        codeHash: challenge.codeHash,
        attemptCount: challenge.attemptCount,
        verifiedAt: null,
        expiresAt: { gt: now },
      },
      data: { verifiedAt: now },
    });

    if (verified.count !== 1) {
      return { status: "conflict" as const };
    }

    const countryChanged = Boolean(
      metadata.countryCode &&
        currentSecurity?.lastCountryCode &&
        metadata.countryCode !== currentSecurity.lastCountryCode,
    );

    await transaction.userSecurity.upsert({
      where: { userId: session.userId },
      create: {
        userId: session.userId,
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
          userId: session.userId,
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
          userId: session.userId,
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
        userId: session.userId,
        eventType: SecurityEventType.LOGIN_SUCCEEDED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Password and email verification sign-in succeeded.",
      },
    });
    await transaction.securityEvent.deleteMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
      },
    });

    return { status: "verified" as const };
  });

  if (result.status === "locked") {
    return Response.json(
      { error: "This account is locked. Contact support or an administrator." },
      { status: 423 },
    );
  }

  if (result.status === "conflict") {
    return Response.json(
      { error: "The code could not be verified. Try again." },
      { status: 409 },
    );
  }

  return Response.json(
    { success: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
