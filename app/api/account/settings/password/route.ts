import { createClient } from "@supabase/supabase-js";
import {
  authorizeDashboardRequest,
  readJsonObject,
} from "@/lib/dashboard/request";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const currentPassword =
    body && typeof body.currentPassword === "string" ? body.currentPassword : null;
  const newPassword =
    body && typeof body.newPassword === "string" ? body.newPassword : null;

  if (!currentPassword || !newPassword || currentPassword === newPassword) {
    return Response.json(
      { error: "Enter your current password and a different password of at least 12 characters." },
      { status: 400 },
    );
  }

  if (
    currentPassword.length > 1024 ||
    newPassword.length < 12 ||
    newPassword.length > 1024
  ) {
    return Response.json(
      { error: "The new password must be between 12 and 1024 characters." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const email = userData.user?.email;

  if (userError || !email || userData.user?.id !== auth.userId) {
    return Response.json({ error: "Sign in again before changing your password." }, { status: 401 });
  }

  const { url, publishableKey } = getSupabaseConfig();
  const verificationClient = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { error: passwordError } = await verificationClient.auth.signInWithPassword({
    email,
    password: currentPassword,
  });

  if (passwordError) {
    return Response.json(
      { error: "The current password is incorrect." },
      { status: 400 },
    );
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateError) {
    return Response.json(
      { error: "The password could not be updated. Check the new password and try again." },
      { status: 400 },
    );
  }

  return Response.json(
    { updated: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
