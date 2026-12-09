import { isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const invalidCredentialsMessage =
  "Sign-in failed or this account is not authorized for the admin area.";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    throw error;
  }

  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const email = payload.email;
  const password = payload.password;

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.includes("@") ||
    email.length > 254 ||
    password.length === 0 ||
    password.length > 1024
  ) {
    return Response.json(
      { error: invalidCredentialsMessage },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: signInData, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return Response.json(
      { error: invalidCredentialsMessage },
      { status: 401 },
    );
  }

  const userId = signInData.user?.id;
  const adminRole = userId
    ? await prisma.adminRole.findUnique({
        where: { userId },
        select: { userId: true },
      })
    : null;

  if (!adminRole) {
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      throw new Error("Could not clear an unauthorized admin session.", {
        cause: signOutError,
      });
    }

    return Response.json(
      { error: invalidCredentialsMessage },
      { status: 401 },
    );
  }

  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (assuranceError) {
    throw new Error("Could not verify the sign-in authentication level.", {
      cause: assuranceError,
    });
  }

  if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
    return Response.json(
      { requiresMfa: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
