import { getAuthenticatedUserId } from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return Response.json({ error: "Sign in with your invitation to continue." }, { status: 401 });
  }

  let staff: {
    firstName: string;
    isActive: boolean;
    user: { loginId: string };
  } | null;
  try {
    staff = await prisma.branchStaff.findUnique({
      where: { userId },
      select: {
        firstName: true,
        isActive: true,
        user: { select: { loginId: true } },
      },
    });
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
  if (!staff?.isActive) {
    return Response.json(
      { error: "An active branch staff invitation is required." },
      { status: 403 },
    );
  }

  return Response.json(
    { firstName: staff.firstName, loginId: staff.user.loginId },
    { headers: { "Cache-Control": "no-store" } },
  );
}
