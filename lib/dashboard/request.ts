import "server-only";

import {
  getAuthenticatedSession,
  getAuthenticatedUserId,
  hasVerifiedTotpAal2,
  isSameOriginRequest,
} from "@/lib/admin/auth";

export type DashboardAuthResult =
  | { userId: string; response?: never }
  | { response: Response; userId?: never };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function authorizeDashboardRequest(
  request: Request,
  requireSameOrigin = false,
): Promise<DashboardAuthResult> {
  if (requireSameOrigin && !isSameOriginRequest(request)) {
    return { response: Response.json({ error: "Forbidden." }, { status: 403 }) };
  }

  const session = await getAuthenticatedSession();

  if (!session) {
    return {
      response: Response.json(
        { error: "Sign in is required." },
        { status: 401 },
      ),
    };
  }

  const userId = await getAuthenticatedUserId(session, true);

  if (!userId) {
    if (!(await hasVerifiedTotpAal2())) {
      return {
        response: Response.json(
          {
            code: "MFA_REQUIRED",
            error: "Complete authenticator verification to continue.",
          },
          { status: 428 },
        ),
      };
    }

    return {
      response: Response.json(
        { error: "Sign in is required." },
        { status: 401 },
      ),
    };
  }

  return { userId };
}

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  let value: unknown;

  try {
    value = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }

    throw error;
  }

  return isRecord(value) ? value : null;
}

export function readString(
  body: Record<string, unknown>,
  field: string,
  maximumLength: number,
  minimumLength = 1,
): string | null {
  const value = body[field];

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length >= minimumLength && trimmed.length <= maximumLength
    ? trimmed
    : null;
}
