import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthShell
      description="Not registered for online mortgage services? Create an account to get started."
      eyebrow="Apex Online Financing"
      title="Sign on using your email address"
    >
      <AuthForm mode="login" />
    </AuthShell>
  );
}