import { connection, NextResponse } from "next/server";
import { isMoneyMovementSchemaNotReady } from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import { getSiteOrigin } from "@/lib/supabase/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  if (
    claimsError ||
    claimsData?.claims?.sub !== data.user.id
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

  const next = new URL(request.url).searchParams.get("next");
  let destination = "/mfa";
  if (next === "branch_setup") {
    try {
      const staff = await prisma.branchStaff.findUnique({
        where: { userId: data.user.id },
        select: { isActive: true },
      });
      if (staff?.isActive) destination = "/branch/setup";
    } catch (branchLookupError) {
      if (!isMoneyMovementSchemaNotReady(branchLookupError)) throw branchLookupError;
    }
  }
  return NextResponse.redirect(new URL(destination, siteOrigin));
}
