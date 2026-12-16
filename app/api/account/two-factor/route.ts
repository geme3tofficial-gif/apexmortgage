import { SecurityEventType } from "@/generated/prisma/client";
import { getAuthenticatedSession, isSameOriginRequest } from "@/lib/admin/auth";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { isMoneyMovementSchemaNotReady } from "@/lib/money-movements";
import { prisma } from "@/lib/prisma";
import { getRequestActivityMetadata } from "@/lib/security/request-metadata";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function authorizeMfaRequest(request: Request, requireSameOrigin: boolean) {
  if (requireSameOrigin && !isSameOriginRequest(request)) {
    return { response: Response.json({ error: "Forbidden." }, { status: 403 }) };
  }

  const session = await getAuthenticatedSession();
  if (!session) {
    return {
      response: Response.json({ error: "Sign in is required." }, { status: 401 }),
    };
  }

  const profile = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true },
  });
  if (!profile) {
    return {
      response: Response.json(
        { error: "This account is not ready for online access." },
        { status: 403 },
      ),
    };
  }

  const security = await prisma.userSecurity.findUnique({
    where: { userId: session.userId },
    select: { lockedAt: true },
  });
  if (security?.lockedAt) {
    const metadata = getRequestActivityMetadata(request);
    await prisma.securityEvent.create({
      data: {
        userId: session.userId,
        eventType: SecurityEventType.LOGIN_LOCKED,
        ipAddress: metadata.ipAddress,
        ipSource: metadata.ipSource,
        countryCode: metadata.countryCode,
        userAgent: metadata.userAgent,
        summary: "Authenticator management blocked while account lock is active.",
      },
    });
    return {
      response: Response.json(
        { error: "This account is locked. Contact support or an administrator." },
        { status: 423 },
      ),
    };
  }

  return { userId: session.userId };
}

async function logMfaEvent(
  userId: string,
  request: Request,
  eventType: SecurityEventType,
  summary: string,
) {
  const metadata = getRequestActivityMetadata(request);
  await prisma.securityEvent.create({
    data: {
      userId,
      eventType,
      ipAddress: metadata.ipAddress,
      ipSource: metadata.ipSource,
      countryCode: metadata.countryCode,
      userAgent: metadata.userAgent,
      summary,
    },
  });
}

export async function GET(request: Request) {
  const auth = await authorizeMfaRequest(request, false);
  if ("response" in auth) return auth.response;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.mfa.listFactors();

  if (error) {
    throw new Error("Could not load authenticator settings.", { cause: error });
  }

  const totpFactors = data.all.filter((factor) => factor.factor_type === "totp");

  return Response.json(
    {
      enabled: totpFactors.some((factor) => factor.status === "verified"),
      factors: totpFactors.map((factor) => ({
        id: factor.id,
        friendlyName: factor.friendly_name ?? "Authenticator app",
        status: factor.status,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  const body = await readJsonObject(request);
  const action = body ? readString(body, "action", 16) : null;
  if (!action) {
    return Response.json({ error: "Unsupported authenticator action." }, { status: 400 });
  }

  if (action === "disable") {
    const auth = await authorizeDashboardRequest(request, true);
    if ("response" in auth) return auth.response;
  }

  const auth = await authorizeMfaRequest(request, false);
  if ("response" in auth) return auth.response;
  const userId = auth.userId;
  const supabase = await createSupabaseServerClient();

  if (action === "enroll") {
    const { data: factors, error: listError } =
      await supabase.auth.mfa.listFactors();

    if (listError) {
      throw new Error("Could not load authenticator settings.", {
        cause: listError,
      });
    }

    const totpFactors = factors.all.filter(
      (factor) => factor.factor_type === "totp",
    );

    if (totpFactors.some((factor) => factor.status === "verified")) {
      return Response.json(
        { error: "An authenticator is already enabled." },
        { status: 409 },
      );
    }

    for (const factor of totpFactors) {
      const { error: removeError } = await supabase.auth.mfa.unenroll({
        factorId: factor.id,
      });

      if (removeError) {
        throw new Error("Could not restart authenticator enrollment.", {
          cause: removeError,
        });
      }
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Surecrest Bank authenticator",
      issuer: "Surecrest Bank",
    });

    if (error) {
      throw new Error("Could not start authenticator enrollment.", { cause: error });
    }

    const qrCodePrefix = "data:image/svg+xml;utf-8,";
    const qrCodeSvg = data.totp.qr_code.startsWith(qrCodePrefix)
      ? data.totp.qr_code.slice(qrCodePrefix.length)
      : data.totp.qr_code;
    if (!qrCodeSvg.trimStart().startsWith("<")) {
      throw new Error("Supabase returned an invalid authenticator QR code.");
    }

    return Response.json(
      {
        factorId: data.id,
        qrCode: `data:image/svg+xml;base64,${Buffer.from(qrCodeSvg, "utf8").toString("base64")}`,
        secret: data.totp.secret,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "verify") {
    const factorId = body ? readString(body, "factorId", 64) : null;
    const code = body ? readString(body, "code", 6, 6) : null;
    if (!factorId || !code || !/^\d{6}$/.test(code)) {
      return Response.json(
        { error: "Enter the authenticator code." },
        { status: 400 },
      );
    }

    const { data: factors, error: listError } =
      await supabase.auth.mfa.listFactors();

    if (listError) {
      throw new Error("Could not verify the authenticator.", { cause: listError });
    }

    const factor = factors.all.find(
      (item) =>
        item.factor_type === "totp" &&
        item.id === factorId &&
        item.status === "unverified",
    );
    if (!factor) {
      return Response.json(
        { error: "The authenticator setup has expired. Start again." },
        { status: 400 },
      );
    }

    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    if (error) {
      await logMfaEvent(
        userId,
        request,
        SecurityEventType.LOGIN_FAILED,
        "Authenticator enrollment code verification failed.",
      );
      return Response.json(
        { error: "The code could not be verified. Check it and try again." },
        { status: 400 },
      );
    }

    await logMfaEvent(
      userId,
      request,
      SecurityEventType.LOGIN_SUCCEEDED,
      "Authenticator enrollment completed successfully.",
    );
    let branchStaffActive = false;
    try {
      const branchStaff = await prisma.branchStaff.findUnique({
        where: { userId },
        select: { isActive: true },
      });
      branchStaffActive = Boolean(branchStaff?.isActive);
    } catch (branchLookupError) {
      if (!isMoneyMovementSchemaNotReady(branchLookupError)) {
        throw branchLookupError;
      }
    }
    return Response.json(
      {
        enabled: true,
        ...(branchStaffActive ? { redirectTo: "/branch" } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "disable") {
    const factorId = body ? readString(body, "factorId", 64) : null;
    const code = body ? readString(body, "code", 6, 6) : null;
    if (!factorId || !code || !/^\d{6}$/.test(code)) {
      return Response.json(
        { error: "Choose an authenticator and enter its current code." },
        { status: 400 },
      );
    }

    const { data: factors, error: listError } =
      await supabase.auth.mfa.listFactors();

    if (listError) {
      throw new Error("Could not load authenticator settings.", {
        cause: listError,
      });
    }

    const factor = factors.totp.find(
      (item) => item.id === factorId && item.status === "verified",
    );
    if (!factor) {
      return Response.json(
        { error: "The authenticator was not found." },
        { status: 404 },
      );
    }

    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    if (verifyError) {
      await logMfaEvent(
        userId,
        request,
        SecurityEventType.LOGIN_FAILED,
        "Authenticator code verification failed before disabling the factor.",
      );
      return Response.json(
        { error: "The authenticator code is incorrect. Try again." },
        { status: 401 },
      );
    }

    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      throw new Error("Could not remove the authenticator.", { cause: error });
    }

    await logMfaEvent(
      userId,
      request,
      SecurityEventType.LOGIN_SUCCEEDED,
      "Authenticator code verified before disabling the factor.",
    );
    return Response.json(
      { enabled: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json({ error: "Unsupported authenticator action." }, { status: 400 });
}
