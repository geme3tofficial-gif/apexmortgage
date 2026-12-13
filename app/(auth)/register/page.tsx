import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <AuthShell
      description="Create an account to manage your everyday and international banking online."
      eyebrow="Surecrest Online Banking"
      title="Register for online banking"
      wide
    >
      <AuthForm mode="register" />
    </AuthShell>
  );
}