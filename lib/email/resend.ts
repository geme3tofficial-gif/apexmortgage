import "server-only";

import { Resend } from "resend";

function getResendConfiguration() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();

  return apiKey && from ? { apiKey, from } : null;
}

export function isResendConfigured(): boolean {
  return getResendConfiguration() !== null;
}

export function getResendClient() {
  const configuration = getResendConfiguration();
  if (!configuration) return null;

  return {
    client: new Resend(configuration.apiKey),
    from: configuration.from,
  };
}
