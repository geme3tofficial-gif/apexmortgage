import { authorizeDashboardRequest, readJsonObject } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  hashTransactionPin,
  isValidTransactionPin,
  verifyTransactionPin,
} from "@/lib/transaction-pin";
import { verifySecurityAnswer } from "@/lib/security/security-questions";

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const security = await prisma.userSecurity.findUnique({
    where: { userId: auth.userId },
    select: {
      transactionPinHash: true,
      securityQuestion1: true,
      securityQuestion2: true,
    },
  });
  const supabase = await createSupabaseServerClient();
  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) {
    return Response.json(
      { error: "Could not load authenticator settings." },
      { status: 500 },
    );
  }

  return Response.json({
    configured: Boolean(security?.transactionPinHash),
    mfaEnabled: factors.totp.some((factor) => factor.status === "verified"),
    securityQuestions: security?.securityQuestion1 && security.securityQuestion2
      ? [security.securityQuestion1, security.securityQuestion2]
      : [],
  });
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid transaction PIN details." }, { status: 400 });
  }

  const pin = body.pin;
  const confirmation = body.confirmation;
  const currentPin = body.currentPin;
  const authenticatorCode =
    typeof body.authenticatorCode === "string" ? body.authenticatorCode.trim() : "";
  if (
    !isValidTransactionPin(pin) ||
    pin !== confirmation ||
    (typeof currentPin !== "string" && currentPin !== undefined)
  ) {
    return Response.json(
      { error: "Enter matching four-digit transaction PINs." },
      { status: 400 },
    );
  }
  if (body.action === "reset") {
    const security = await prisma.userSecurity.findUnique({
      where: { userId: auth.userId },
      select: {
        transactionPinHash: true,
        securityQuestion1: true,
        securityAnswerHash1: true,
        securityQuestion2: true,
        securityAnswerHash2: true,
      },
    });
    const answer1 = typeof body.securityAnswer1 === "string" ? body.securityAnswer1.trim() : "";
    const answer2 = typeof body.securityAnswer2 === "string" ? body.securityAnswer2.trim() : "";
    if (
      !security?.securityQuestion1 ||
      !security.securityAnswerHash1 ||
      !security.securityQuestion2 ||
      !security.securityAnswerHash2
    ) {
      return Response.json({ error: "Security questions are not set for this account." }, { status: 400 });
    }
    if (
      !(await verifySecurityAnswer(answer1, security.securityAnswerHash1)) ||
      !(await verifySecurityAnswer(answer2, security.securityAnswerHash2))
    ) {
      return Response.json({ error: "One or more security answers are incorrect." }, { status: 401 });
    }
    await prisma.userSecurity.update({
      where: { userId: auth.userId },
      data: { transactionPinHash: hashTransactionPin(pin) },
    });
    return Response.json({
      configured: true,
      message: "Transaction PIN reset using your security questions.",
    });
  }

  if (!/^\d{6}$/.test(authenticatorCode)) {
    return Response.json({ error: "Enter the six-digit authenticator code." }, { status: 400 });
  }

  const security = await prisma.userSecurity.findUnique({
    where: { userId: auth.userId },
    select: { transactionPinHash: true },
  });
  if (
    security?.transactionPinHash &&
    (!isValidTransactionPin(currentPin) ||
      !verifyTransactionPin(currentPin, security.transactionPinHash))
  ) {
    return Response.json({ error: "The current transaction PIN is incorrect." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) {
    return Response.json({ error: "Could not load authenticator factors." }, { status: 500 });
  }
  const factor = factors.totp.find((item) => item.status === "verified");
  if (!factor) {
    return Response.json({ error: "A verified authenticator app is required." }, { status: 400 });
  }
  const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: authenticatorCode,
  });
  if (verifyError) {
    return Response.json({ error: "The authenticator code is incorrect." }, { status: 401 });
  }

  await prisma.userSecurity.upsert({
    where: { userId: auth.userId },
    create: { userId: auth.userId, transactionPinHash: hashTransactionPin(pin) },
    update: { transactionPinHash: hashTransactionPin(pin) },
  });
  return Response.json({
    configured: true,
    message: security?.transactionPinHash
      ? "Transaction PIN changed."
      : "Transaction PIN created.",
  });
}
