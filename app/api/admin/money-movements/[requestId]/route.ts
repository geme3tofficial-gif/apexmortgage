import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
  MoneyMovementReviewError,
  reviewMoneyMovement,
} from "@/lib/money-movements";
import { readJsonObject } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }
  const adminRole = await prisma.adminRole.findUnique({
    where: { userId },
    select: { userId: true },
  });
  if (!adminRole) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  const { requestId } = await params;
  if (!uuidPattern.test(requestId)) {
    return Response.json({ error: "Invalid request ID." }, { status: 400 });
  }

  const body = await readJsonObject(request);
  const decision = body?.decision;
  const reviewReason =
    body && typeof body.reviewReason === "string"
      ? body.reviewReason.trim()
      : "";
  if (
    (decision !== "APPROVE" &&
      decision !== "REJECT" &&
      decision !== "SUSPEND") ||
    reviewReason.length > 500 ||
    ((decision === "REJECT" || decision === "SUSPEND") &&
      reviewReason.length < 8)
  ) {
    return Response.json(
      {
        error:
          "Choose approve, reject, or suspend. Reject and suspend require a reason of 8 to 500 characters.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction((transaction) =>
      reviewMoneyMovement(
        transaction,
        requestId,
        userId,
        decision,
        reviewReason,
      ),
    );

    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof MoneyMovementReviewError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}
