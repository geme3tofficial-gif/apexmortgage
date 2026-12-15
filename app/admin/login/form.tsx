"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import styles from "../admin.module.css";

export default function AdminLoginForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [factorId, setFactorId] = useState("");

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPending(true);
    setMessage("");

    try {
      if (requiresMfa) {
        const formData = new FormData(event.currentTarget);
        const response = await fetch("/api/auth/mfa/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ factorId, code: formData.get("code") }),
        });
        const result = (await response.json()) as { error?: string };

        if (!response.ok) {
          setMessage(result.error ?? "Verification failed. Try again.");
          return;
        }

        router.replace("/admin");
        return;
      }

      const formData = new FormData(event.currentTarget);
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
        }),
      });
      const result: {
        error?: string;
        requiresMfa?: boolean;
        factorId?: string;
      } =
        response.status === 204
        ? {}
        : await response.json() as {
            error?: string;
            requiresMfa?: boolean;
            factorId?: string;
          };

      if (!response.ok) {
        setMessage(result.error ?? "Sign-in failed. Please try again.");
        return;
      }

      if (result.requiresMfa) {
        if (!result.factorId) {
          setMessage("Authenticator verification is unavailable. Try again.");
          return;
        }
        setFactorId(result.factorId);
        setRequiresMfa(true);
        return;
      }

      router.replace("/admin");
    } catch {
      setMessage(
        requiresMfa
          ? "Verification failed. Please try again."
          : "Sign-in failed. Please try again.",
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form className={styles.loginForm} onSubmit={submitLogin}>
      {requiresMfa ? (
        <label className={styles.loginField}>
          <span>Authenticator code</span>
          <input
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            minLength={6}
            name="code"
            pattern="[0-9]{6}"
            required
            type="text"
          />
        </label>
      ) : (
        <>
          <label className={styles.loginField}>
            <span>Email address</span>
            <input autoComplete="username" name="email" required type="email" />
          </label>
          <label className={styles.loginField}>
            <span>Password</span>
            <input
              autoComplete="current-password"
              name="password"
              required
              type="password"
            />
          </label>
        </>
      )}
      {message && (
        <p aria-live="polite" className={styles.formError} role="alert">
          {message}
        </p>
      )}
      <button className={styles.primaryButton} disabled={isPending} type="submit">
        {isPending
          ? "Please wait..."
          : requiresMfa
            ? "Verify and sign in"
            : "Sign in"}
      </button>
    </form>
  );
}
