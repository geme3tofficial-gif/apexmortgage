import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <AuthShell
      description="Conveniently manage your mortgage plans and account details online."
      eyebrow="Apex Online Financing"
      title="Register to finance your way"
      wide
    >
      <AuthForm mode="register" />
    </AuthShell>
  );
}