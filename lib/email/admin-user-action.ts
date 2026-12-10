import "server-only";

import { getResendClient } from "@/lib/email/resend";

export type AdminUserAction = "deactivate" | "remove_login" | "close_accounts";

const actionMessages: Record<AdminUserAction, string> = {
  deactivate: "An administrator requested a temporary deactivation of online sign-in.",
  remove_login: "An administrator requested removal of your online sign-in identity.",
  close_accounts:
    "An administrator requested removal of your online sign-in and closure of your Apex accounts.",
};

export async function sendAdminUserActionNotice(
  userId: string,
  email: string,
  action: AdminUserAction,
) {
  const emailClient = getResendClient();

  if (!emailClient) {
    return {
      sent: false,
      error: "Email delivery is not configured.",
    };
  }

  try {
    const result = await emailClient.client.emails.send(
      {
        from: emailClient.from,
        to: email,
        subject: "Important update to your Apex Mortgage account",
        text: [
          "Hello,",
          "",
          actionMessages[action],
          "Financial and audit records are retained where required.",
          "If you do not recognize this request, contact Apex Mortgage support.",
        ].join("\n"),
      },
      {
        idempotencyKey: `admin-user-action-${userId}-${action}-${Math.floor(Date.now() / 86_400_000)}`,
      },
    );

    if (result.error || !result.data?.id) {
      return {
        sent: false,
        error: "The email provider did not confirm delivery.",
      };
    }

    return { sent: true };
  } catch {
    return {
      sent: false,
      error: "The email provider could not send the notice.",
    };
  }
}
