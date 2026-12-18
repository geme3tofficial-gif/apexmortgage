import "server-only";

import { getResendClient } from "@/lib/email/resend";

export async function sendRegistrationDetails({
  email,
  loginId,
  userId,
}: {
  email: string;
  loginId: string;
  userId: string;
}) {
  const emailClient = getResendClient();
  if (!emailClient) return { sent: false };

  try {
    const result = await emailClient.client.emails.send(
      {
        from: emailClient.from,
        to: email,
        subject: "Confirm your Surecrest account — your User ID",
        text: [
          "Welcome to Surecrest Bank.",
          "",
          `Your User ID is ${loginId}.`,
          "Use this User ID with your password to sign in after email confirmation.",
          "Please also use the account-validation email sent by Surecrest to confirm your email address.",
          "",
          "Never share your password, transaction PIN, or authenticator code.",
        ].join("\n"),
      },
      {
        idempotencyKey: `registration-details-${userId}`,
      },
    );
    return { sent: !result.error && Boolean(result.data?.id) };
  } catch {
    return { sent: false };
  }
}
