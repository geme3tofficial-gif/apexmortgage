import type { Metadata } from "next";
import { Suspense } from "react";
import AuthForm from "../../../components/auth-form";
import AuthShell from "../../../components/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

async function LoginForm({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const { confirmation } = await searchParams;

  return (
    <AuthForm
      initialMessage={
        confirmation === "failed"
          ? "This email confirmation link could not be completed. It may have expired; contact support for help."
          : undefined
      }
      mode="login"
    />
  );
}

export default function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  return (
    <AuthShell
      description="Sign in with your 10-digit User ID and password. Not registered? Create an account to get started."
      eyebrow="Surecrest Online Banking"
      title="Sign on using your User ID"
    >
      <Suspense fallback={<AuthForm mode="login" />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}