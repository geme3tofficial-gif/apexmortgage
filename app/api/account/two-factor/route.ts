import { authorizeDashboardRequest, readJsonObject, readString } from "@/lib/dashboard/request";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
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
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const action = body ? readString(body, "action", 16) : null;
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

    return Response.json(
      {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "verify") {
    const factorId = body ? readString(body, "factorId", 64) : null;
    const code = body ? readString(body, "code", 8, 6) : null;
    if (!factorId || !code || !/^\d{6,8}$/.test(code)) {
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
      return Response.json(
        { error: "The code could not be verified. Check it and try again." },
        { status: 400 },
      );
    }

    return Response.json(
      { enabled: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "disable") {
    const factorId = body ? readString(body, "factorId", 64) : null;
    const code = body ? readString(body, "code", 8, 6) : null;
    if (!factorId || !code || !/^\d{6,8}$/.test(code)) {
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
      return Response.json(
        { error: "The authenticator code is incorrect. Try again." },
        { status: 401 },
      );
    }

    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      throw new Error("Could not remove the authenticator.", { cause: error });
    }

    return Response.json(
      { enabled: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json({ error: "Unsupported authenticator action." }, { status: 400 });
}
