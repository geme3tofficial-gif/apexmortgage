import "server-only";

import { getResendClient } from "@/lib/email/resend";

export async function sendUserIdReminder({
  email,
  loginId,
  userId,
}: {
  email: string;
  loginId: string;
  userId: string;
}): Promise<{ sent: boolean }> {
  const emailClient = getResendClient();
  if (!emailClient) return { sent: false };

  try {
    const result = await emailClient.client.emails.send(
      {
        from: emailClient.from,
        to: email,
        subject: "Your Apex Mortgage User ID",
        text: [
          "You requested a reminder of your Apex Mortgage User ID.",
          "",
          `Your User ID is ${loginId}.`,
          "Use this ID with your password to sign in.",
          "",
          "This message does not sign you in. Never share your password or authenticator code.",
        ].join("\n"),
      },
      {
        idempotencyKey: `user-id-reminder-${userId}-${Math.floor(Date.now() / 3600000)}`,
      },
    );

    return { sent: !result.error && Boolean(result.data?.id) };
  } catch {
    return { sent: false };
  }
}
