import { authorizeDashboardRequest } from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ recipientId: string }> },
) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const { recipientId } = await params;
  if (!uuidPattern.test(recipientId)) {
    return Response.json({ error: "Recipient not found." }, { status: 404 });
  }

  const result = await prisma.recipient.updateMany({
    where: { id: recipientId, userId: auth.userId, isActive: true },
    data: { isActive: false },
  });

  if (result.count !== 1) {
    return Response.json({ error: "Recipient not found." }, { status: 404 });
  }

  return new Response(null, { status: 204 });
}
