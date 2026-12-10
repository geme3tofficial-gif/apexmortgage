"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "../lib/supabase/client";

type ResetView =
  | "request"
  | "checking"
  | "sent"
  | "update"
  | "complete"
  | "invalid";

function resetRequestErrorMessage(error: { code?: string; status?: number }) {
  if (
    error.status === 429 ||
    error.code === "over_email_send_rate_limit" ||
    error.code === "over_request_rate_limit"
  ) {
    return "Too many reset requests. Please wait a while before trying again.";
  }

  if (error.code === "email_address_invalid") {
    return "Enter a valid email address and try again.";
  }

  return "We couldn't send reset instructions right now. Please try again later.";
}

export default function PasswordResetForm() {
  const [view, setView] = useState<ResetView>("request");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const recoveryToken = fragment.get("access_token");
    const hasRecoveryCode = url.searchParams.has("code");
    const hasRecoveryToken =
      fragment.get("type") === "recovery" && recoveryToken !== null;
    const callbackError =
      url.searchParams.get("error_code") ??
      fragment.get("error_code") ??
      url.searchParams.get("error");
    let active = true;

    if (callbackError) {
      queueMicrotask(() => {
        if (active) {
          setView("invalid");
          setErrorMessage(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
        }
      });
      return () => {
        active = false;
      };
    }

    if (!hasRecoveryCode && !hasRecoveryToken) {
      return;
    }

    queueMicrotask(() => {
      if (active) {
        setView("checking");
      }
    });
    const supabase = createSupabaseBrowserClient();
    let recoveryEventReceived = false;
    let recoveryEventTimeout: number | undefined;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        recoveryEventReceived = true;
        setErrorMessage("");
        setView("update");
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data: { session }, error }) => {
        if (!active) {
          return;
        }

        if (
          recoveryEventReceived ||
          (hasRecoveryToken && session?.access_token === recoveryToken)
        ) {
          setView("update");
          return;
        }

        if (error) {
          setView("invalid");
          setErrorMessage(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
          return;
        }

        if (hasRecoveryCode) {
          recoveryEventTimeout = window.setTimeout(() => {
            if (active && !recoveryEventReceived) {
              setView("invalid");
              setErrorMessage(
                "This password reset link is invalid or has expired. Request a new one to continue.",
              );
            }
          }, 500);
          return;
        }

        setView("invalid");
        setErrorMessage(
          "This password reset link is invalid or has expired. Request a new one to continue.",
        );
      })
      .catch(() => {
        if (active) {
          setView("invalid");
          setErrorMessage(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
      if (recoveryEventTimeout !== undefined) {
        window.clearTimeout(recoveryEventTimeout);
      }
    };
  }, []);

  async function handleRequestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        setErrorMessage(resetRequestErrorMessage(error));
        return;
      }

      setView("sent");
    } catch {
      setErrorMessage(
        "We couldn't send reset instructions right now. Please try again later.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (password.length < 12) {
      setErrorMessage("Your password must be at least 12 characters.");
      return;
    }

    if (password !== passwordConfirmation) {
      setErrorMessage("The passwords do not match. Please try again.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({
        password,
      });

      if (error) {
        setErrorMessage(
          "We couldn't update your password. The reset link may have expired; request a new one and try again.",
        );
        return;
      }

      setView("complete");
    } catch {
      setErrorMessage(
        "We couldn't update your password. The reset link may have expired; request a new one and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (view === "checking") {
    return (
      <>
        <p aria-live="polite" className="auth-message" role="status">
          Verifying your password reset link...
        </p>
        <div className="auth-switch">
          <span>Need help?</span>
          <Link href="/login">Return to sign in</Link>
        </div>
      </>
    );
  }

  if (view === "sent" || view === "complete") {
    return (
      <>
        <p
          aria-live="polite"
          className="auth-message auth-message-success"
          role="status"
        >
          {view === "sent"
            ? "If an account matches that email, reset instructions will be sent. Check your inbox and spam folder."
            : "Your password has been updated. You can now sign in with your new password."}
        </p>
        <div className="auth-switch">
          <Link href="/login">Return to sign in</Link>
        </div>
      </>
    );
  }

  if (view === "invalid") {
    return (
      <>
        <p
          aria-live="assertive"
          className="auth-message auth-message-error"
          role="alert"
        >
          {errorMessage}
        </p>
        <div className="auth-actions">
          <button
            className="button button-primary"
            onClick={() => {
              setErrorMessage("");
              setView("request");
            }}
            type="button"
          >
            Request a new reset link
          </button>
        </div>
        <div className="auth-switch">
          <Link href="/login">Return to sign in</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <form
        className="auth-form"
        onSubmit={
          view === "update" ? handleUpdatePassword : handleRequestReset
        }
      >
        {view === "request" ? (
          <>
            <label htmlFor="reset-email">Email address</label>
            <input
              autoComplete="email"
              id="reset-email"
              name="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
            <p className="auth-form-hint">
              We&apos;ll email you a secure link to choose a new password.
            </p>
          </>
        ) : (
          <>
            <label htmlFor="new-password">New password</label>
            <input
              autoComplete="new-password"
              id="new-password"
              minLength={12}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              autoComplete="new-password"
              id="confirm-password"
              minLength={12}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
              required
              type="password"
              value={passwordConfirmation}
            />
          </>
        )}
        {errorMessage && (
          <p
            aria-live="assertive"
            className="auth-message auth-message-error"
            role="alert"
          >
            {errorMessage}
          </p>
        )}
        <div className="auth-actions">
          <button
            className="button button-primary"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting
              ? "Please wait..."
              : view === "update"
                ? "Update password"
                : "Send reset link"}
          </button>
        </div>
      </form>
      <div className="auth-switch">
        <span>Remembered your password?</span>
        <Link href="/login">Sign in</Link>
      </div>
    </>
  );
}
