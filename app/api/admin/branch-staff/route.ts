import { Prisma } from "@/generated/prisma/client";
import { getAuthenticatedUserId, isSameOriginRequest } from "@/lib/admin/auth";
import {
  isMoneyMovementSchemaNotReady,
  moneyMovementSchemaNotReadyResponse,
} from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getAdminActorId() {
  const actorUserId = await getAuthenticatedUserId();
  if (!actorUserId) return null;

  const adminRole = await prisma.adminRole.findUnique({
    where: { userId: actorUserId },
    select: { userId: true },
  });
  return adminRole?.userId ?? null;
}

export async function GET() {
  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  try {
    const [branches, staff] = await Promise.all([
      prisma.branchCashAccount.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
      prisma.branchStaff.findMany({
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
        select: {
          userId: true,
          email: true,
          firstName: true,
          lastName: true,
          isActive: true,
          createdAt: true,
          branchCashAccount: { select: { id: true, name: true, currency: true } },
        },
      }),
    ]);

    return Response.json(
      { branches, staff },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const actorUserId = await getAdminActorId();
  if (!actorUserId) {
    return Response.json(
      { error: "Administrator access is required." },
      { status: 401 },
    );
  }

  if (!isSupabaseAdminConfigured()) {
    return Response.json(
      { error: "Staff invitations are not configured. Contact the system administrator." },
      { status: 503 },
    );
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
  if (!isRecord(body)) {
    return Response.json({ error: "Invalid staff details." }, { status: 400 });
  }

  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const firstName =
    typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName =
    typeof body.lastName === "string" ? body.lastName.trim() : "";
  const branchCashAccountId = body.branchCashAccountId;

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    firstName.length < 1 ||
    firstName.length > 100 ||
    lastName.length < 1 ||
    lastName.length > 100 ||
    typeof branchCashAccountId !== "string"
  ) {
    return Response.json(
      { error: "Enter the staff member's name, valid email, and assigned branch." },
      { status: 400 },
    );
  }

  let branch: { id: string } | null;
  try {
    await prisma.branchStaff.count();
    branch = await prisma.branchCashAccount.findUnique({
      where: { id: branchCashAccountId, isActive: true },
      select: { id: true },
    });
  } catch (error) {
    if (isMoneyMovementSchemaNotReady(error)) {
      return moneyMovementSchemaNotReadyResponse();
    }
    throw error;
  }
  if (!branch) {
    return Response.json({ error: "The selected branch is unavailable." }, { status: 400 });
  }

  const existingUser = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id::text AS id
    FROM auth.users
    WHERE lower(email) = ${email}
    LIMIT 1
  `;
  if (existingUser.length > 0) {
    return Response.json(
      { error: "That email already has a sign-in. Use a new staff email address." },
      { status: 409 },
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: invited, error: inviteError } =
    await supabase.auth.admin.inviteUserByEmail(email, {
      data: { first_name: firstName, last_name: lastName, account_type: "branch_staff" },
      redirectTo: new URL(
        "/auth/callback?next=branch_setup",
        request.url,
      ).toString(),
    });

  if (inviteError || !invited.user?.id) {
    return Response.json(
      { error: inviteError?.message ?? "Could not create the staff invitation." },
      { status: 502 },
    );
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await transaction.user.create({
        data: {
          id: invited.user.id,
          firstName,
          lastName,
        },
      });
      await transaction.userSecurity.create({
        data: { userId: invited.user.id },
      });
      await transaction.branchStaff.create({
        data: {
          userId: invited.user.id,
          email,
          firstName,
          lastName,
          branchCashAccountId,
          invitedByUserId: actorUserId,
        },
      });
    });
  } catch (error) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(
      invited.user.id,
    );
    if (cleanupError) {
      throw new Error(
        "The invitation was sent but staff access could not be saved or rolled back. Contact support before retrying.",
        { cause: cleanupError },
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "A staff account already exists for that email." },
        { status: 409 },
      );
    }
    throw error;
  }

  return Response.json(
    { staff: { userId: invited.user.id, email, firstName, lastName, branchCashAccountId } },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
