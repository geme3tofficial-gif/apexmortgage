import "server-only";

import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || typeof userId !== "string" || !uuidPattern.test(userId)) {
    return null;
  }

  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (assuranceError) {
    throw new Error("Could not verify the session's authentication level.", {
      cause: assuranceError,
    });
  }

  if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
    return null;
  }

  const security = await prisma.userSecurity.findUnique({
    where: { userId },
    select: { lockedAt: true },
  });

  return security?.lockedAt ? null : userId;
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");

  return origin !== null && origin === new URL(request.url).origin;
}
