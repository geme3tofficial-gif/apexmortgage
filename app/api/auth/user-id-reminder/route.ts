import { SecurityEventType } from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { readJsonObject, readString } from "@/lib/dashboard/request";
import { isResendConfigured } from "@/lib/email/resend";
import { sendUserIdReminder } from "@/lib/email/user-id-reminder";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";

const genericMessage =
  "If the email matches a confirmed account, we’ll send its User ID.";
const unavailableMessage =
  "User ID reminders are temporarily unavailable. Please try again later.";
const reminderWindowMs = 60 * 60 * 1000;
const maximumUserReminders = 3;
const maximumIpReminders = 10;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await readJsonObject(request);
  const emailValue = body ? readString(body, "email", 254) : null;
  if (!emailValue || !emailValue.includes("@")) {
    return Response.json(
      { error: "Enter the email address registered to your account." },
      { status: 400 },
    );
  }

  if (!isResendConfigured()) {
    return Response.json({ error: unavailableMessage }, { status: 503 });
  }

  const email = emailValue.toLowerCase();
  const matches = await prisma.$queryRaw<
    Array<{
      id: string;
      email: string;
      loginId: string;
      emailConfirmedAt: Date | null;
    }>
  >`
    SELECT users.id::text AS id,
           auth_users.email AS email,
           users.login_id AS "loginId",
           auth_users.email_confirmed_at AS "emailConfirmedAt"
    FROM public.users AS users
    INNER JOIN auth.users AS auth_users ON auth_users.id = users.id
    WHERE lower(auth_users.email) = ${email}
    LIMIT 1
  `;
  const account = matches[0];
  const metadata = getRequestActivityMetadata(request);
  const cutoff = new Date(Date.now() - reminderWindowMs);
  const trustedIp =
    metadata.ipAddress &&
    (metadata.ipSource === "cloudflare" || metadata.ipSource === "vercel")
      ? metadata.ipAddress
      : null;

  const [userAttempts, ipAttempts] = await Promise.all([
    account
      ? prisma.securityEvent.count({
          where: {
            userId: account.id,
            eventType: SecurityEventType.USER_ID_REMINDER_REQUESTED,
            createdAt: { gte: cutoff },
          },
        })
      : Promise.resolve(0),
    trustedIp
      ? prisma.securityEvent.count({
          where: {
            ipAddress: trustedIp,
            eventType: SecurityEventType.USER_ID_REMINDER_REQUESTED,
            createdAt: { gte: cutoff },
          },
        })
      : Promise.resolve(0),
  ]);
  const rateLimited =
    userAttempts >= maximumUserReminders || ipAttempts >= maximumIpReminders;

  if (!rateLimited) {
    await prisma.securityEvent.create({
      data: {
        ...(account ? { userId: account.id } : {}),
        eventType: SecurityEventType.USER_ID_REMINDER_REQUESTED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "User ID reminder requested.",
      },
    });
  }

  if (!account || !account.emailConfirmedAt || rateLimited) {
    return Response.json({ message: genericMessage }, { status: 202 });
  }

  const result = await sendUserIdReminder({
    email: account.email,
    loginId: account.loginId,
    userId: account.id,
  });

  if (!result.sent) {
    return Response.json({ error: unavailableMessage }, { status: 503 });
  }

  return Response.json({ message: genericMessage }, { status: 202 });
}
