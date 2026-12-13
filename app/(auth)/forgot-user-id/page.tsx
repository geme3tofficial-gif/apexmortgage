import type { Metadata } from "next";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Forgot User ID" };

export default function ForgotUserIdPage() {
  return (
    <AuthShell
      description="Enter the confirmed email address on your account. If it matches, we’ll email your 10-digit User ID. This does not sign you in."
      eyebrow="Surecrest Online Banking"
      title="Forgot your User ID?"
    >
      <AuthForm mode="user-id" submitLabel="Send User ID reminder" />
    </AuthShell>
  );
}
