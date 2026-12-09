"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import styles from "../admin.module.css";

export default function AdminLoginForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isPending, setIsPending] = useState(false);

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPending(true);
    setMessage("");

    const formData = new FormData(event.currentTarget);

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
        }),
      });

      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? "Sign-in failed. Please try again.");
        return;
      }

      router.replace("/admin");
    } catch {
      setMessage("Sign-in failed. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form className={styles.loginForm} onSubmit={submitLogin}>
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
      {message && (
        <p aria-live="polite" className={styles.formError} role="alert">
          {message}
        </p>
      )}
      <button className={styles.primaryButton} disabled={isPending} type="submit">
        {isPending ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
