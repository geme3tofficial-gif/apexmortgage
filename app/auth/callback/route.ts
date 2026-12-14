import { connection, NextResponse } from "next/server";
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

  if (error || !data.session) {
    console.error("Supabase email confirmation failed.", {
      errorCode: error?.code ?? "missing_session",
      status: error?.status ?? null,
    });
    return NextResponse.redirect(
      new URL("/login?confirmation=failed", siteOrigin),
    );
  }

  return NextResponse.redirect(new URL("/dashboard", siteOrigin));
}
