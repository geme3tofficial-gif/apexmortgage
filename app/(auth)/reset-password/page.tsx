import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <AuthShell
      description="Already registered for online mortgage services? Sign on to your account."
      eyebrow="Apex Online Financing"
      title="Forgot password"
    >
      <AuthForm mode="reset" />
    </AuthShell>
  );
}