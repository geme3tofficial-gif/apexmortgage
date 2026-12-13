import {
  Prisma,
  SupportTicketStatus,
} from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { verifySecurityAnswer } from "@/lib/security/security-questions";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type EmailRow = { email: string | null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getAccountEmail(userId: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<EmailRow[]>`
    SELECT email
    FROM auth.users
    WHERE id = ${userId}::uuid
    LIMIT 1
  `;
  return rows[0]?.email ?? null;
}

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
  }

  const [email, accounts, security, appeals] = await Promise.all([
    getAccountEmail(userId),
    prisma.account.findMany({
      where: { userId, transferSuspended: true },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        accountNumber: true,
        accountType: true,
      },
    }),
    prisma.userSecurity.findUnique({
      where: { userId },
      select: {
        securityQuestion1: true,
        securityAnswerHash1: true,
        securityQuestion2: true,
        securityAnswerHash2: true,
      },
    }),
    prisma.suspensionAppeal.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        accountId: true,
        status: true,
        createdAt: true,
        account: { select: { accountType: true } },
      },
    }),
  ]);

  const securityQuestions =
    security?.securityQuestion1 &&
    security.securityAnswerHash1 &&
    security.securityQuestion2 &&
    security.securityAnswerHash2
      ? [
          { key: "answer1", prompt: security.securityQuestion1 },
          { key: "answer2", prompt: security.securityQuestion2 },
        ]
      : null;

  return Response.json(
    {
      email,
      accounts: accounts.map((account) => ({
        id: account.id,
        accountType: account.accountType,
        accountNumberLastFour: account.accountNumber.slice(-4),
      })),
      securityQuestions,
      appeals: appeals.map((appeal) => ({
        id: appeal.id,
        accountId: appeal.accountId,
        accountType: appeal.account.accountType,
        status: appeal.status,
        createdAt: appeal.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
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
    return Response.json({ error: "Invalid appeal details." }, { status: 400 });
  }

  const accountId = body.accountId;
  const emailValue = body.email;
  const reasonValue = body.reason;
  const answer1 = body.answer1;
  const answer2 = body.answer2;

  if (
    typeof accountId !== "string" ||
    !uuidPattern.test(accountId) ||
    typeof emailValue !== "string" ||
    emailValue.trim().length < 3 ||
    emailValue.trim().length > 254 ||
    typeof reasonValue !== "string" ||
    reasonValue.trim().length < 8 ||
    reasonValue.trim().length > 4000 ||
    (answer1 !== undefined &&
      (typeof answer1 !== "string" || answer1.trim().length > 200)) ||
    (answer2 !== undefined &&
      (typeof answer2 !== "string" || answer2.trim().length > 200))
  ) {
    return Response.json({ error: "Provide valid appeal details." }, { status: 400 });
  }

  const [registeredEmail, account, security] = await Promise.all([
    getAccountEmail(userId),
    prisma.account.findFirst({
      where: { id: accountId, userId, transferSuspended: true },
      select: { id: true },
    }),
    prisma.userSecurity.findUnique({
      where: { userId },
      select: {
        securityQuestion1: true,
        securityAnswerHash1: true,
        securityQuestion2: true,
        securityAnswerHash2: true,
        appealVerificationFailedCount: true,
        appealVerificationLockedUntil: true,
      },
    }),
  ]);

  if (!registeredEmail || emailValue.trim().toLowerCase() !== registeredEmail.toLowerCase()) {
    return Response.json(
      { error: "Enter the email address registered to this account." },
      { status: 400 },
    );
  }

  if (!account) {
    return Response.json(
      { error: "This account is not currently suspended for transfers." },
      { status: 404 },
    );
  }

  const hasSecurityQuestions = Boolean(
    security?.securityQuestion1 &&
      security.securityAnswerHash1 &&
      security.securityQuestion2 &&
      security.securityAnswerHash2,
  );

  if (
    hasSecurityQuestions &&
    security?.securityAnswerHash1 &&
    security.securityAnswerHash2
  ) {
    const now = new Date();
    if (
      security.appealVerificationLockedUntil &&
      security.appealVerificationLockedUntil > now
    ) {
      return Response.json(
        { error: "Too many incorrect attempts. Please try again later." },
        { status: 429 },
      );
    }

    const [firstAnswerValid, secondAnswerValid] =
      typeof answer1 === "string" && typeof answer2 === "string"
        ? await Promise.all([
            verifySecurityAnswer(answer1, security.securityAnswerHash1),
            verifySecurityAnswer(answer2, security.securityAnswerHash2),
          ])
        : [false, false];
    const answersValid = firstAnswerValid && secondAnswerValid;
    const verification = await prisma.$transaction(async (transaction) => {
      const [current] = await transaction.$queryRaw<
        Array<{ failedCount: number; lockedUntil: Date | null }>
      >`
        SELECT appeal_verification_failed_count AS "failedCount",
               appeal_verification_locked_until AS "lockedUntil"
        FROM user_security
        WHERE user_id = ${userId}::uuid
        FOR UPDATE
      `;
      if (!current) {
        throw new Error("The user's security settings are unavailable.");
      }

      const checkedAt = new Date();
      if (current.lockedUntil && current.lockedUntil > checkedAt) {
        return { valid: false, locked: true };
      }
      if (answersValid) {
        await transaction.userSecurity.update({
          where: { userId },
          data: {
            appealVerificationFailedCount: 0,
            appealVerificationLockedUntil: null,
          },
        });
        return { valid: true, locked: false };
      }

      const failures = current.failedCount + 1;
      const lockedUntil =
        failures >= 5 ? new Date(checkedAt.getTime() + 15 * 60 * 1000) : null;
      await transaction.userSecurity.update({
        where: { userId },
        data: {
          appealVerificationFailedCount: lockedUntil ? 0 : failures,
          appealVerificationLockedUntil: lockedUntil,
        },
      });
      return { valid: false, locked: Boolean(lockedUntil) };
    });

    if (!verification.valid) {
      return Response.json(
        {
          error: verification.locked
            ? "Too many incorrect attempts. Please try again in 15 minutes."
            : "The security answers could not be verified.",
        },
        { status: verification.locked ? 429 : 400 },
      );
    }
  }

  const existingAppeal = await prisma.suspensionAppeal.findFirst({
    where: {
      accountId,
      status: {
        in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
      },
    },
    select: { id: true },
  });
  if (existingAppeal) {
    return Response.json(
      { error: "An appeal for this account is already being reviewed." },
      { status: 409 },
    );
  }

  try {
    const appeal = await prisma.suspensionAppeal.create({
      data: {
        userId,
        accountId,
        email: registeredEmail,
        reason: reasonValue.trim(),
        securityQuestionsPassed: hasSecurityQuestions,
      },
      select: { id: true },
    });
    return Response.json(
      { success: true, appealId: appeal.id },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "An appeal for this account is already being reviewed." },
        { status: 409 },
      );
    }
    throw error;
  }
}
