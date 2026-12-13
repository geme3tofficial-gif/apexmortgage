import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthShell
      description="Sign in with your 10-digit User ID and password. Not registered? Create an account to get started."
      eyebrow="Surecrest Online Banking"
      title="Sign on using your User ID"
    >
      <AuthForm mode="login" />
    </AuthShell>
  );
}