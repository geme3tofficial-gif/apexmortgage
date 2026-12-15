"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "./auth-shell";

type Factor = { id: string; status: string };
type Enrollment = { factorId: string; qrCode: string; secret: string };

export default function MfaGate() {
  const router = useRouter();
  const [factorId, setFactorId] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [needsEnrollment, setNeedsEnrollment] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadFactors() {
      try {
        const response = await fetch("/api/account/two-factor", {
          cache: "no-store",
        });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        const result = (await response.json()) as {
          error?: string;
          factors?: Factor[];
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load authenticator details.");
        }

        const verifiedFactor = result.factors?.find(
          (factor) => factor.status === "verified",
        );
        if (verifiedFactor) {
          if (active) setFactorId(verifiedFactor.id);
          return;
        }

        if (active) setNeedsEnrollment(true);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load authenticator details.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadFactors();
    return () => {
      active = false;
    };
  }, [router]);

  async function beginEnrollment() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enroll" }),
      });
      const result = (await response.json()) as Enrollment & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not start authenticator setup.");
      }
      setEnrollment(result);
      setNeedsEnrollment(false);
    } catch (enrollError) {
      setError(
        enrollError instanceof Error
          ? enrollError.message
          : "Could not start authenticator setup.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        enrollment ? "/api/account/two-factor" : "/api/auth/mfa/verify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            enrollment
              ? {
                  action: "verify",
                  factorId: enrollment.factorId,
                  code: formData.get("code"),
                }
              : { factorId, code: formData.get("code") },
          ),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        success?: boolean;
        enabled?: boolean;
      };
      if (!response.ok || !(result.success || result.enabled)) {
        throw new Error(result.error ?? "Could not verify the authenticator code.");
      }

      router.replace("/dashboard");
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : "Could not verify the authenticator code.",
      );
    } finally {
      setBusy(false);
    }
  }

  const isEnrollment = enrollment !== null;
  const readyForVerification = isEnrollment || Boolean(factorId);
  const isSetup = isEnrollment || needsEnrollment;

  return (
    <AuthShell
      description={
        loading
          ? "Preparing your secure sign-in."
          : isSetup
            ? "Connect an authenticator app to protect your account."
            : "Enter a current six-digit code from your authenticator app."
      }
      eyebrow="Account security"
      title={isSetup ? "Set up your authenticator" : "Verify your sign-in"}
    >
      <div aria-busy={loading} className="mfa-gate-content">
        {loading ? (
          <p className="mfa-copy">Loading authenticator details...</p>
        ) : needsEnrollment && !isEnrollment ? (
          <>
            <p className="mfa-copy">
              An authenticator app is required. Set it up now to continue.
            </p>
            <button
              className="button button-primary mfa-button"
              disabled={busy}
              onClick={() => void beginEnrollment()}
              type="button"
            >
              {busy ? "Starting setup..." : "Set up authenticator"}
            </button>
          </>
        ) : isEnrollment ? (
          <>
            <p className="mfa-copy">
              Scan the code with your authenticator app, or enter the setup key
              below. Then confirm with a six-digit code from the app.
            </p>
            <div className="mfa-qr-frame">
              <Image
                alt="Authenticator setup QR code"
                height={190}
                src={enrollment.qrCode}
                unoptimized
                width={190}
              />
            </div>
            <label className="field mfa-secret-field">
              <span>Manual setup key (not the six-digit code)</span>
              <input
                autoComplete="off"
                className="mfa-secret-input"
                readOnly
                value={enrollment.secret}
              />
            </label>
            <details className="mfa-manual-details">
              <summary>How to enter the setup key manually</summary>
              <p>
                In your authenticator app, choose Add account or Enter setup
                key. Enter this key as the account key and select Time-based
                (TOTP). Keep the key private; anyone with it can generate your
                codes.
              </p>
            </details>
          </>
        ) : (
          <p className="mfa-copy">
            Open your authenticator app and enter the current code for your
            account.
          </p>
        )}

        {!loading && readyForVerification && (
          <form
            className="mfa-code-form"
            onSubmit={(event) => void verifyCode(event)}
          >
            <label className="field">
              <span>Six-digit authenticator code</span>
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
            {error && (
              <p className="auth-message auth-message-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="button button-primary mfa-button"
              disabled={busy}
              type="submit"
            >
              {busy
                ? "Verifying..."
                : isEnrollment
                  ? "Verify and enable"
                  : "Verify and continue"}
            </button>
          </form>
        )}
        {!readyForVerification && error && (
          <p className="auth-message auth-message-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </AuthShell>
  );
}
