import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getResendClient } from "@/lib/email/resend";
import { prisma } from "@/lib/prisma";

export const emailMfaCodeLifetimeMs = 10 * 60 * 1000;
export const emailMfaMaximumAttempts = 5;

export type EmailMfaIssueResult =
  | "sent"
  | "rate_limited"
  | "not_configured"
  | "schema_not_ready"
  | "delivery_failed";

export function getEmailMfaSecret(): string | null {
  const secret =
    process.env.EMAIL_MFA_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  return secret && secret.length >= 32 ? secret : null;
}

export function hashEmailMfaCode(
  sessionId: string,
  code: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${sessionId}:${code}`)
    .digest("hex");
}

export function isEmailMfaCodeValid(
  sessionId: string,
  code: string,
  storedHash: string,
  secret: string,
): boolean {
  const expected = Buffer.from(
    hashEmailMfaCode(sessionId, code, secret),
    "hex",
  );
  const actual = Buffer.from(storedHash, "hex");

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function sendEmailMfaCode(
  email: string,
  code: string,
): Promise<void> {
  const resend = getResendClient();
  if (!resend) {
    throw new Error("Email delivery is not configured.");
  }

  const { data, error } = await resend.client.emails.send({
    from: resend.from,
    to: email,
    subject: "Your sign-in verification code",
    text: `Your one-time sign-in code is ${code}. It expires in 10 minutes. Do not share this code with anyone.`,
  });

  if (error || !data?.id) {
    throw new Error("The sign-in verification email could not be sent.", {
      cause: error,
    });
  }
}

export async function issueEmailMfaChallenge({
  sessionId,
  userId,
  email,
}: {
  sessionId: string;
  userId: string;
  email: string;
}): Promise<EmailMfaIssueResult> {
  const secret = getEmailMfaSecret();
  if (!secret) return "not_configured";

  const now = new Date();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  let recentChallenge: { sessionId: string } | null;

  try {
    await prisma.emailMfaChallenge.deleteMany({
      where: { verifiedAt: null, expiresAt: { lte: now } },
    });
    recentChallenge = await prisma.emailMfaChallenge.findFirst({
      where: {
        userId,
        verifiedAt: null,
        createdAt: { gt: new Date(now.getTime() - 60 * 1000) },
      },
      select: { sessionId: true },
    });

    if (!recentChallenge) {
      await prisma.emailMfaChallenge.create({
        data: {
          sessionId,
          userId,
          codeHash: hashEmailMfaCode(sessionId, code, secret),
          expiresAt: new Date(now.getTime() + emailMfaCodeLifetimeMs),
        },
      });
    }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2021" || error.code === "P2022")
    ) {
      return "schema_not_ready";
    }
    throw error;
  }

  if (recentChallenge) return "rate_limited";

  try {
    await sendEmailMfaCode(email, code);
  } catch (error) {
    console.error("Email sign-in verification could not be delivered.", error);
    await prisma.emailMfaChallenge.delete({ where: { sessionId } });
    return "delivery_failed";
  }

  return "sent";
}
