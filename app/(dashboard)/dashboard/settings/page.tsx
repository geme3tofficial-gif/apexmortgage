"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import styles from "../dashboard.module.css";

export default function SettingsPage() {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const newPassword = formData.get("newPassword");
    const confirmation = formData.get("confirmPassword");

    if (newPassword !== confirmation) {
      setError("The new passwords do not match.");
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: formData.get("currentPassword"),
          newPassword,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not change your password.");
      form.reset();
      setMessage("Your password has been updated.");
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Could not change your password.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account preferences</p>
          <h1>Settings</h1>
          <p>Update your sign-in password and review your security options.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Change password</h2>
        </div>
        <form className={styles.formStack} onSubmit={(event) => void changePassword(event)}>
          <label className={styles.field}>
            <span>Current password</span>
            <input autoComplete="current-password" minLength={1} name="currentPassword" required type="password" />
          </label>
          <label className={styles.field}>
            <span>New password</span>
            <input autoComplete="new-password" minLength={12} name="newPassword" required type="password" />
          </label>
          <label className={styles.field}>
            <span>Confirm new password</span>
            <input autoComplete="new-password" minLength={12} name="confirmPassword" required type="password" />
          </label>
          <div className={styles.formActions}>
            <button className={styles.buttonPrimary} disabled={busy} type="submit">
              {busy ? "Updating..." : "Change password"}
            </button>
          </div>
        </form>
      </section>

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Two-factor authentication</h2>
        </div>
        <p className={styles.modalCopy}>
          Add an authenticator app as a second sign-in step for this account.
        </p>
        <Link className={styles.buttonLink} href="/dashboard/two-factor-authentication">
          Manage two-factor authentication
        </Link>
      </section>
    </main>
  );
}
