"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "../../dashboard.module.css";

export default function EmailSignInVerificationPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/auth/mfa/email/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: formData.get("code") }),
      });
      const result = (await response.json().catch(() => null)) as
        | { error?: string; success?: boolean }
        | null;

      if (!response.ok || !result?.success) {
        throw new Error(result?.error ?? "Could not verify the email code.");
      }

      router.replace("/dashboard");
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : "Could not verify the email code.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account security</p>
          <h1>Two-factor authentication</h1>
          <p>Enter the one-time code sent to the email address linked to your account.</p>
        </div>
      </header>

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Verify your sign-in</h2>
        </div>
        <p className={styles.modalCopy}>
          Check your email, including the spam folder. The six-digit code expires in 10 minutes.
        </p>
        <form className={styles.formStack} onSubmit={(event) => void verifyCode(event)}>
          <label className={styles.field}>
            <span>Email verification code</span>
            <input
              autoComplete="one-time-code"
              autoFocus
              inputMode="numeric"
              maxLength={6}
              minLength={6}
              name="code"
              pattern="[0-9]{6}"
              required
            />
          </label>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          <button className={styles.buttonPrimary} disabled={busy} type="submit">
            {busy ? "Verifying..." : "Verify and continue"}
          </button>
        </form>
      </section>
    </main>
  );
}
