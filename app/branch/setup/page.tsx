"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/auth-shell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import styles from "../branch.module.css";

export default function BranchSetupPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/branch/setup", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string;
          firstName?: string;
          loginId?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not verify this invitation.");
        }
        if (active) setFirstName(result.firstName ?? "");
        if (active) setLoginId(result.loginId ?? "");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not verify this invitation.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function setInitialPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 12 || password.length > 1024) {
      setError("Choose a password between 12 and 1024 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        throw new Error("Could not set your password. Reopen the invitation link and try again.");
      }

      router.replace("/branch");
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not set your password.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      description="Choose a password to finish setting up your branch staff access."
      eyebrow="Branch staff invitation"
      title={firstName ? `Welcome, ${firstName}` : "Set up your access"}
      panelStyle="authenticator-glass"
    >
      {loading ? (
        <p className={styles.feedback}>Verifying your invitation...</p>
      ) : error && !firstName ? (
        <p className={styles.error} role="alert">{error}</p>
      ) : (
        <>
          <p className={styles.feedback}>
            Your User ID is <strong>{loginId}</strong>. Save it for future sign-ins.
          </p>
          <form
            className={styles.setupForm}
            onSubmit={(event) => void setInitialPassword(event)}
          >
            <label>
              <span>New password</span>
              <input
                autoComplete="new-password"
                maxLength={1024}
                minLength={12}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <label>
              <span>Confirm new password</span>
              <input
                autoComplete="new-password"
                maxLength={1024}
                minLength={12}
                onChange={(event) => setConfirmation(event.target.value)}
                required
                type="password"
                value={confirmation}
              />
            </label>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <button className="button button-primary" disabled={busy} type="submit">
              {busy ? "Saving password..." : "Set password and continue"}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
