import "server-only";

import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

type BranchStaffAuthorization =
  | {
      userId: string;
      branchCashAccountId: string;
      response?: never;
    }
  | {
      response: Response;
      userId?: never;
      branchCashAccountId?: never;
    };

export async function authorizeBranchStaffRequest(
  request: Request,
  requireSameOrigin = false,
): Promise<BranchStaffAuthorization> {
  if (requireSameOrigin && !isSameOriginRequest(request)) {
    return {
      response: Response.json({ error: "Forbidden." }, { status: 403 }),
    };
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

  try {
    const [staff, security] = await Promise.all([
      prisma.branchStaff.findUnique({
        where: { userId: session.userId },
        select: {
          userId: true,
          branchCashAccountId: true,
          isActive: true,
          branchCashAccount: { select: { isActive: true } },
        },
      }),
      prisma.userSecurity.findUnique({
        where: { userId: session.userId },
        select: { lockedAt: true },
      }),
    ]);

    if (security?.lockedAt) {
      return {
        response: Response.json(
          { error: "This account is locked. Contact an administrator." },
          { status: 423 },
        ),
      };
    }

    if (!staff?.isActive || !staff.branchCashAccount.isActive) {
      return {
        response: Response.json(
          { error: "Active branch staff access is required." },
          { status: 403 },
        ),
      };
    }

    return {
      userId: staff.userId,
      branchCashAccountId: staff.branchCashAccountId,
    };
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return { response: moneyMovementSchemaNotReadyResponse() };
    }
    throw error;
  }
}
