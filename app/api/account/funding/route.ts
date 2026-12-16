import { authorizeDashboardRequest } from "@/lib/dashboard/request";

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  return Response.json(
    { error: "Customer self-service funding is unavailable." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
