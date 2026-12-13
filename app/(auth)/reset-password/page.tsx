import type { Metadata } from "next";
import PasswordResetForm from "../../../components/password-reset-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <AuthShell
      description="Enter the email address associated with your account and we'll send you a secure password reset link."
      eyebrow="Surecrest Online Banking"
      title="Reset your password"
    >
      <PasswordResetForm />
    </AuthShell>
  );
}