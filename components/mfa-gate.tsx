"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ClipboardEvent } from "react";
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
  const [codeDigits, setCodeDigits] = useState<string[]>(Array(6).fill(""));
  const codeInputs = useRef<Array<HTMLInputElement | null>>([]);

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
    const code = codeDigits.join("");
    if (!/^\d{6}$/.test(code)) {
      setError("Enter all six digits from your authenticator app.");
      return;
    }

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
                  code,
                }
              : { factorId, code },
          ),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        success?: boolean;
        enabled?: boolean;
        redirectTo?: string;
      };
      if (!response.ok || !(result.success || result.enabled)) {
        throw new Error(result.error ?? "Could not verify the authenticator code.");
      }

      router.replace(result.redirectTo ?? "/dashboard");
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

  function updateCodeDigit(index: number, value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    if (!digits) {
      setCodeDigits((current) => current.map((digit, position) =>
        position === index ? "" : digit,
      ));
      return;
    }

    setCodeDigits((current) => {
      const next = [...current];
      for (let offset = 0; offset < digits.length && index + offset < 6; offset += 1) {
        next[index + offset] = digits[offset];
      }
      return next;
    });
    codeInputs.current[Math.min(index + digits.length, 5)]?.focus();
    setError("");
  }

  function pasteCode(event: ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!digits) return;

    event.preventDefault();
    setCodeDigits(Array.from({ length: 6 }, (_, index) => digits[index] ?? ""));
    codeInputs.current[Math.min(digits.length, 5)]?.focus();
    setError("");
  }

  function moveCodeFocus(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "Backspace" && !codeDigits[index] && index > 0) {
      codeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      codeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      codeInputs.current[index + 1]?.focus();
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
      panelStyle="authenticator-glass"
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
            <fieldset className="mfa-code-fieldset">
              <legend>Six-digit authenticator code</legend>
              <div aria-label="Six-digit authenticator code" className="mfa-code-inputs" role="group">
                {codeDigits.map((digit, index) => (
                  <input
                    aria-label={`Digit ${index + 1} of 6`}
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    autoFocus={index === 0}
                    inputMode="numeric"
                    key={index}
                    maxLength={1}
                    onChange={(event) => updateCodeDigit(index, event.currentTarget.value)}
                    onKeyDown={(event) => moveCodeFocus(event, index)}
                    onPaste={pasteCode}
                    pattern="[0-9]"
                    ref={(element) => {
                      codeInputs.current[index] = element;
                    }}
                    type="text"
                    value={digit}
                  />
                ))}
              </div>
            </fieldset>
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
