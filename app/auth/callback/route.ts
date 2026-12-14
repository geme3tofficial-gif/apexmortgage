import { connection, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { issueEmailMfaChallenge } from "@/lib/security/email-mfa";
import { getSiteOrigin } from "@/lib/supabase/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  await connection();
  const siteOrigin = getSiteOrigin(request);
  const code = new URL(request.url).searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?confirmation=failed", siteOrigin),
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.session || !data.user) {
    console.error("Supabase email confirmation failed.", {
      errorCode: error?.code ?? "missing_session",
      status: error?.status ?? null,
    });
    return NextResponse.redirect(
      new URL("/login?confirmation=failed", siteOrigin),
    );
  }

  const profile = await prisma.user.findUnique({
    where: { id: data.user.id },
    select: { id: true },
  });

  if (!profile) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      console.error("Could not sign out an email-confirmed user without a profile.", {
        errorCode: signOutError.code ?? "unknown",
        status: signOutError.status ?? null,
      });
    }

    return NextResponse.redirect(
      new URL("/login?confirmation=profile_missing", siteOrigin),
    );
  }

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const sessionId = claimsData?.claims?.session_id;
  const email = data.user.email?.trim().toLowerCase();

  if (
    claimsError ||
    claimsData?.claims?.sub !== data.user.id ||
    typeof sessionId !== "string" ||
    !uuidPattern.test(sessionId) ||
    !email
  ) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear an unverified email-confirmation session.", {
        cause: signOutError,
      });
    }

    return NextResponse.redirect(
      new URL("/login?confirmation=failed", siteOrigin),
    );
  }

  const issueResult = await issueEmailMfaChallenge({
    sessionId,
    userId: data.user.id,
    email,
  });

  if (issueResult !== "sent") {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error("Could not clear the unverified email-confirmation session.", {
        cause: signOutError,
      });
    }

    return NextResponse.redirect(
      new URL("/login?confirmation=failed", siteOrigin),
    );
  }

  return NextResponse.redirect(
    new URL("/dashboard/two-factor-authentication/verify-email", siteOrigin),
  );
}
