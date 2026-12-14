import "server-only";

import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AuthenticatedSession = {
  userId: string;
  sessionId: string | null;
};

export async function getAuthenticatedSession(): Promise<AuthenticatedSession | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || typeof userId !== "string" || !uuidPattern.test(userId)) {
    return null;
  }

  const sessionId = data?.claims?.session_id;
  return {
    userId,
    sessionId:
      typeof sessionId === "string" && uuidPattern.test(sessionId)
        ? sessionId
        : null,
  };
}

export async function getAuthenticatedUserId(
  session?: AuthenticatedSession,
): Promise<string | null> {
  const authenticatedSession = session ?? (await getAuthenticatedSession());
  if (!authenticatedSession) return null;

  const { userId, sessionId } = authenticatedSession;
  const emailChallenge = sessionId
    ? await prisma.emailMfaChallenge.findUnique({
        where: { sessionId },
        select: { userId: true, verifiedAt: true },
      })
    : null;

  if (
    emailChallenge?.userId === userId &&
    emailChallenge.verifiedAt === null
  ) {
    return null;
  }

  const { data: assurance, error: assuranceError } =
    await (await createSupabaseServerClient()).auth.mfa.getAuthenticatorAssuranceLevel();

  if (assuranceError) {
    throw new Error("Could not verify the session's authentication level.", {
      cause: assuranceError,
    });
  }

  if (
    assurance.nextLevel === "aal2" &&
    assurance.currentLevel !== "aal2" &&
    emailChallenge?.userId !== userId
  ) {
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
