"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import {
  MAX_PROFILE_IMAGE_SIZE_BYTES,
  PROFILE_IMAGE_CONTENT_TYPES,
} from "@/lib/profile-image";
import styles from "../dashboard.module.css";
import PinCodeModal from "../pin-code-modal";

export default function SettingsPage() {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null);
  const [profileImageBusy, setProfileImageBusy] = useState(false);
  const [transactionPinConfigured, setTransactionPinConfigured] = useState(false);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [securityQuestions, setSecurityQuestions] = useState<string[]>([]);
  const [pinModal, setPinModal] = useState<"change" | "authenticator" | "reset" | null>(null);
  const [pendingPinValues, setPendingPinValues] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    fetch("/api/account/settings/transaction-pin", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          configured?: boolean;
          mfaEnabled?: boolean;
          securityQuestions?: string[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? "Could not load transaction PIN settings.");
        setTransactionPinConfigured(Boolean(result.configured));
        setMfaEnabled(Boolean(result.mfaEnabled));
        setSecurityQuestions(result.securityQuestions ?? []);
      })
      .catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Could not load transaction PIN settings.");
      });
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/account/settings/profile-image", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string;
          imageUrl?: string | null;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load your profile picture.");
        }
        return result;
      })
      .then((result) => {
        if (!active) return;
        setProfileImageUrl(result.imageUrl ?? null);
        if (
          new URLSearchParams(window.location.search).get("profileImage") ===
          "failed"
        ) {
          setError(
            "Your account was created, but the profile picture could not be uploaded. Try again here.",
          );
          window.history.replaceState(null, "", window.location.pathname);
        }
      })
      .catch((loadError) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load your profile picture.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function changeTransactionPin(values: Record<string, string>) {
    if (values.pin !== values.confirmation) {
      setError("The transaction PINs do not match.");
      return;
    }
    setError("");
    setPendingPinValues(values);
    setPinModal("authenticator");
  }

  async function submitTransactionPinAuthenticator(values: Record<string, string>) {
    if (!pendingPinValues) return;
    if (!/^\d{6}$/.test(values.authenticatorCode ?? "")) {
      setError("Enter the six-digit authenticator code.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/account/settings/transaction-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: pendingPinValues.pin,
          confirmation: pendingPinValues.confirmation,
          currentPin: pendingPinValues.currentPin || undefined,
          authenticatorCode: values.authenticatorCode,
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string; configured?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Could not update the transaction PIN.");
      setTransactionPinConfigured(Boolean(result.configured));
      setMessage(result.message ?? "Transaction PIN updated.");
      setPendingPinValues(null);
      setPinModal(null);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not update the transaction PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function resetTransactionPin(values: Record<string, string>) {
    if (values.pin !== values.confirmation) {
      setError("The transaction PINs do not match.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/account/settings/transaction-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset",
          pin: values.pin,
          confirmation: values.confirmation,
          securityAnswer1: values.securityAnswer1,
          securityAnswer2: values.securityAnswer2,
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not reset the transaction PIN.");
      setMessage(result.message ?? "Transaction PIN reset.");
      setPinModal(null);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not reset the transaction PIN.");
    } finally {
      setBusy(false);
    }
  }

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

  async function saveProfileImage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!profileImageFile) {
      setError("Choose a profile picture to upload.");
      return;
    }

    setProfileImageBusy(true);
    setError("");
    setMessage("");

    try {
      const formData = new FormData();
      formData.set("profileImage", profileImageFile);
      const response = await fetch("/api/account/settings/profile-image", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as {
        error?: string;
        imageUrl?: string | null;
        warning?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update your profile picture.");
      }
      setProfileImageUrl(result.imageUrl ?? null);
      setProfileImageFile(null);
      form.reset();
      setMessage(result.warning ?? "Your profile picture has been updated.");
      window.dispatchEvent(new Event("dashboard:profile-image-updated"));
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not update your profile picture.",
      );
    } finally {
      setProfileImageBusy(false);
    }
  }

  async function removeProfileImage() {
    if (!profileImageUrl || !window.confirm("Remove your profile picture?")) {
      return;
    }

    setProfileImageBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/settings/profile-image", {
        method: "DELETE",
      });
      const result = (await response.json()) as {
        error?: string;
        warning?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not remove your profile picture.");
      }
      setProfileImageUrl(null);
      setProfileImageFile(null);
      setMessage(result.warning ?? "Your profile picture has been removed.");
      window.dispatchEvent(new Event("dashboard:profile-image-updated"));
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not remove your profile picture.",
      );
    } finally {
      setProfileImageBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account preferences</p>
          <h1>Settings</h1>
          <p>Manage your profile picture, sign-in password, and security options.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Profile picture</h2>
        </div>
        <div className={styles.profileImageEditor}>
          <div className={styles.profileImagePreview}>
            {profileImageUrl ? (
              <Image
                alt="Your profile picture"
                height={112}
                src={profileImageUrl}
                unoptimized
                width={112}
              />
            ) : (
              <span>No picture</span>
            )}
          </div>
          <div className={styles.profileImageActions}>
            <p className={styles.profileImageHelp}>
              Add a JPEG, PNG, or WebP image up to 4 MB.
            </p>
            <form
              className={styles.profileImageForm}
              onSubmit={(event) => void saveProfileImage(event)}
            >
              <label
                className={styles.profileImageUploadControl}
                aria-disabled={profileImageBusy}
              >
                <input
                  accept={PROFILE_IMAGE_CONTENT_TYPES.join(",")}
                  className={styles.profileImageInput}
                  disabled={profileImageBusy}
                  name="profileImage"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0] ?? null;
                    if (file && file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
                      setError("Choose an image smaller than 4 MB.");
                      event.currentTarget.value = "";
                      setProfileImageFile(null);
                      return;
                    }
                    setError("");
                    setProfileImageFile(file);
                  }}
                  type="file"
                />
                <span
                  aria-hidden="true"
                  className={styles.profileImageUploadIcon}
                >
                  <svg
                    fill="none"
                    height="26"
                    viewBox="0 0 24 24"
                    width="26"
                  >
                    <path
                      d="M4 7.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 9v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                    <circle
                      cx="12"
                      cy="13"
                      r="3.25"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                    <path
                      d="M18 10h.01"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="2.5"
                    />
                  </svg>
                </span>
                <span className={styles.profileImageUploadCopy}>
                  <strong>
                    {profileImageFile?.name ?? "Upload a profile picture"}
                  </strong>
                  <span>
                    {profileImageFile
                      ? "Selected — save to apply"
                      : "Choose an image · JPEG, PNG, or WebP · up to 4 MB"}
                  </span>
                </span>
                <svg
                  aria-hidden="true"
                  className={styles.profileImageUploadArrow}
                  fill="none"
                  height="20"
                  viewBox="0 0 24 24"
                  width="20"
                >
                  <path
                    d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v4h14v-4"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </label>
              <div className={styles.formActions}>
                <button
                  className={styles.buttonPrimary}
                  disabled={profileImageBusy || !profileImageFile}
                  type="submit"
                >
                  {profileImageBusy ? "Saving..." : "Save picture"}
                </button>
                {profileImageUrl && (
                  <button
                    className={styles.buttonSecondary}
                    disabled={profileImageBusy}
                    onClick={() => void removeProfileImage()}
                    type="button"
                  >
                    Remove picture
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </section>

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
          <h2>Transaction PIN</h2>
        </div>
        {transactionPinConfigured ? (
          <>
            <p className={styles.modalCopy}>A transaction PIN is configured.</p>
            <div className={styles.formActions}>
              {mfaEnabled ? (
                <button className={styles.buttonPrimary} onClick={() => setPinModal("change")} type="button">
                  Change transaction PIN
                </button>
              ) : (
                <Link className={styles.buttonLink} href="/dashboard/two-factor-authentication">
                  Set up authenticator app
                </Link>
              )}
            </div>
          </>
        ) : (
          <>
            <p className={styles.modalCopy}>Create your transaction PIN for every transaction.</p>
            <div className={styles.formActions}>
              {mfaEnabled ? (
                <button className={styles.buttonPrimary} onClick={() => setPinModal("change")} type="button">
                  Create transaction PIN
                </button>
              ) : (
                <Link className={styles.buttonLink} href="/dashboard/two-factor-authentication">
                  Set up authenticator app to create transaction PIN
                </Link>
              )}
            </div>
          </>
        )}
      </section>

      {transactionPinConfigured && (
        <section className={styles.listPanel}>
          <div className={styles.listPanelHeader}>
            <h2>Reset transaction PIN with security questions</h2>
          </div>
          {securityQuestions.length === 2 ? (
            <button className={styles.buttonSecondary} onClick={() => setPinModal("reset")} type="button">
              Reset transaction PIN
            </button>
          ) : (
            <p className={styles.modalCopy}>Security questions are not configured for this account.</p>
          )}
        </section>
      )}

      {pinModal === "change" && mfaEnabled && (
        <PinCodeModal
          busy={busy}
          description={transactionPinConfigured
            ? "Enter your current PIN, then enter and confirm your new transaction PIN."
            : "Enter and confirm your new transaction PIN."}
          fields={[
            ...(transactionPinConfigured
              ? [{ key: "currentPin", label: "Current transaction PIN", kind: "pin" as const }]
              : []),
            { key: "pin", label: "New transaction PIN", kind: "pin" },
            { key: "confirmation", label: "Confirm transaction PIN", kind: "pin" },
          ]}
          onClose={() => setPinModal(null)}
          onSubmit={changeTransactionPin}
          title={transactionPinConfigured ? "Change transaction PIN" : "Create transaction PIN"}
        />
      )}
      {pinModal === "authenticator" && (
        <PinCodeModal
          busy={busy}
          description="Enter the six-digit code from your authenticator app."
          fields={[{ key: "authenticatorCode", label: "Authenticator app code", kind: "code" }]}
          onClose={() => {
            setPendingPinValues(null);
            setPinModal(null);
          }}
          onSubmit={submitTransactionPinAuthenticator}
          title="Authenticator app code"
        />
      )}
      {pinModal === "reset" && (
        <PinCodeModal
          busy={busy}
          fields={[
            { key: "securityAnswer1", label: securityQuestions[0], kind: "text" },
            { key: "securityAnswer2", label: securityQuestions[1], kind: "text" },
            { key: "pin", label: "New transaction PIN", kind: "pin" },
            { key: "confirmation", label: "Confirm transaction PIN", kind: "pin" },
          ]}
          onClose={() => setPinModal(null)}
          onSubmit={resetTransactionPin}
          title="Reset transaction PIN"
        />
      )}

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
