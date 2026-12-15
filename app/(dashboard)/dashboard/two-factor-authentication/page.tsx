"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import DashboardModal from "../dashboard-modal";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type Factor = { id: string; friendlyName: string; status: string };
type Enrollment = { factorId: string; qrCode: string; secret: string };

export default function TwoFactorAuthenticationPage() {
  const router = useRouter();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [disableTarget, setDisableTarget] = useState<Factor | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const loadFactors = useCallback(async () => {
    const response = await fetch("/api/account/two-factor", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (response.status === 428) {
      router.replace("/mfa");
      setLoading(false);
      return;
    }
    const result = (await response.json()) as {
      error?: string;
      factors?: Factor[];
    };
    if (!response.ok) throw new Error(result.error ?? "Could not load security settings.");
    setFactors(result.factors ?? []);
    setLoaded(true);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const refresh = () => {
      loadFactors().catch((loadError: unknown) => {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load security settings.",
        );
        setLoading(false);
      });
    };
    refresh();
  }, [loadFactors]);

  async function beginEnrollment() {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enroll" }),
      });
      const result = (await response.json()) as Enrollment & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not start authenticator setup.");
      setEnrollment(result);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not start authenticator setup.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment) return;
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          factorId: enrollment.factorId,
          code: formData.get("code"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not verify the code.");
      setEnrollment(null);
      setMessage("Authenticator enabled. You will need it each time you sign in.");
      await loadFactors();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Could not verify the code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disableAuthenticator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disableTarget) return;
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disable",
          factorId: disableTarget.id,
          code: formData.get("code"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not disable the authenticator.");
      setDisableTarget(null);
      setMessage("Authenticator disabled.");
      router.replace("/mfa?setup=1");
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not disable the authenticator.",
      );
    } finally {
      setBusy(false);
    }
  }

  const verifiedFactors = factors.filter((factor) => factor.status === "verified");
  const isPendingEnrollment = factors.some((factor) => factor.status === "unverified");

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account security</p>
          <h1>Two-factor authentication</h1>
          <p>An authenticator app is required to sign in and access your account.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section aria-busy={loading} className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Authenticator app</h2>
          {loading ? (
            <span className={`${styles.skeletonBlock} ${styles.skeletonStatus}`} aria-hidden="true" />
          ) : !loaded ? (
            <span className={styles.pill}>Unavailable</span>
          ) : (
            <span className={styles.pill}>
              {verifiedFactors.length > 0 ? "Enabled" : "Not enabled"}
            </span>
          )}
        </div>
        <p className={styles.modalCopy}>
          Use a time-based code from your authenticator app to verify sign-ins. Surecrest Bank does not store the shared secret in the application database.
        </p>
        {loading ? (
          <ListingSkeleton label="authenticator settings" rows={2} />
        ) : !loaded ? (
          <p className={styles.emptyState}>Security settings could not be loaded.</p>
        ) : verifiedFactors.length > 0 ? (
          <div className={styles.factorRow}>
            {verifiedFactors.map((factor) => (
              <div key={factor.id}>
                <strong>{factor.friendlyName}</strong>
                <small>Verified authenticator</small>
              </div>
            ))}
            <button
              className={styles.buttonSecondary}
              onClick={() => setDisableTarget(verifiedFactors[0])}
              type="button"
            >
              Disable
            </button>
          </div>
        ) : (
          <button
            className={styles.buttonPrimary}
            disabled={busy || isPendingEnrollment}
            onClick={() => void beginEnrollment()}
            type="button"
          >
            {busy ? "Starting..." : "Set up authenticator"}
          </button>
        )}
        {isPendingEnrollment && !enrollment && (
          <p className={styles.inlineNotice}>
            An unfinished setup was found. Start setup again to generate a fresh code.
          </p>
        )}
      </section>

      {enrollment && (
        <DashboardModal
          onClose={() => setEnrollment(null)}
          title="Set up your authenticator"
        >
          <div className={styles.enrollmentContent}>
            <p className={styles.modalCopy}>
              Scan this code with your authenticator app, then enter the six-digit code to confirm setup.
            </p>
            <Image
              alt="Authenticator setup QR code"
              className={styles.qrCode}
              height={190}
              src={enrollment.qrCode}
              unoptimized
              width={190}
            />
            <label className={styles.field}>
              <span>Manual setup key (not the six-digit code)</span>
              <input autoComplete="off" readOnly value={enrollment.secret} />
            </label>
            <p className={styles.modalCopy}>
              In your authenticator app, choose Add account or Enter setup key.
              Enter this key as the account key and choose Time-based (TOTP).
              Then enter the six-digit code shown by the app below. Keep this
              setup key private; anyone with it can generate your codes.
            </p>
            <form className={styles.formStack} onSubmit={(event) => void verifyEnrollment(event)}>
              <label className={styles.field}>
                <span>Authenticator code</span>
                <input
                  autoComplete="one-time-code"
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
                {busy ? "Verifying..." : "Verify and enable"}
              </button>
            </form>
          </div>
        </DashboardModal>
      )}

      {disableTarget && (
        <DashboardModal
          onClose={() => setDisableTarget(null)}
          title="Disable authenticator?"
        >
          <form className={styles.formStack} onSubmit={(event) => void disableAuthenticator(event)}>
            <p className={styles.modalCopy}>
              Enter a current authenticator code to confirm. You will need to set up an authenticator again before accessing protected account features.
            </p>
            <label className={styles.field}>
              <span>Authenticator code</span>
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                minLength={6}
                name="code"
                pattern="[0-9]{6}"
                required
              />
            </label>
            {error && <p className={styles.alert} role="alert">{error}</p>}
            <div className={styles.modalActions}>
              <button
                className={styles.buttonSecondary}
                onClick={() => setDisableTarget(null)}
                type="button"
              >
                Cancel
              </button>
              <button className={styles.buttonPrimary} disabled={busy} type="submit">
                {busy ? "Disabling..." : "Disable"}
              </button>
            </div>
          </form>
        </DashboardModal>
      )}
    </main>
  );
}
