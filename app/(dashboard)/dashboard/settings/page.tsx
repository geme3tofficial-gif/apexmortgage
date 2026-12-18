"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import {
  MAX_PROFILE_IMAGE_SIZE_BYTES,
  PROFILE_IMAGE_CONTENT_TYPES,
} from "@/lib/profile-image";
import styles from "../dashboard.module.css";

export default function SettingsPage() {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null);
  const [profileImageBusy, setProfileImageBusy] = useState(false);
  const [transactionPinConfigured, setTransactionPinConfigured] = useState(false);
  const [securityQuestions, setSecurityQuestions] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/account/settings/transaction-pin", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          configured?: boolean;
          securityQuestions?: string[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? "Could not load transaction PIN settings.");
        setTransactionPinConfigured(Boolean(result.configured));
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

  async function changeTransactionPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (formData.get("pin") !== formData.get("confirmation")) {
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
          pin: formData.get("pin"),
          confirmation: formData.get("confirmation"),
          currentPin: formData.get("currentPin") || undefined,
          authenticatorCode: formData.get("authenticatorCode"),
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string; configured?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Could not update the transaction PIN.");
      form.reset();
      setTransactionPinConfigured(Boolean(result.configured));
      setMessage(result.message ?? "Transaction PIN updated.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not update the transaction PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function resetTransactionPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (formData.get("pin") !== formData.get("confirmation")) {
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
          pin: formData.get("pin"),
          confirmation: formData.get("confirmation"),
          securityAnswer1: formData.get("securityAnswer1"),
          securityAnswer2: formData.get("securityAnswer2"),
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not reset the transaction PIN.");
      form.reset();
      setMessage(result.message ?? "Transaction PIN reset.");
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
        <p className={styles.modalCopy}>
          {transactionPinConfigured
            ? "A transaction PIN is configured."
            : "Create your transaction PIN for every transaction."}
        </p>
        <form className={styles.formStack} onSubmit={(event) => void changeTransactionPin(event)}>
          {transactionPinConfigured && (
            <label className={styles.field}>
              <span>Current transaction PIN</span>
              <input autoComplete="off" inputMode="numeric" minLength={4} maxLength={8} name="currentPin" pattern="[0-9]{4,8}" required type="password" />
            </label>
          )}
          <label className={styles.field}>
            <span>New transaction PIN</span>
            <input autoComplete="off" inputMode="numeric" minLength={4} maxLength={8} name="pin" pattern="[0-9]{4,8}" required type="password" />
          </label>
          <label className={styles.field}>
            <span>Confirm new transaction PIN</span>
            <input autoComplete="off" inputMode="numeric" minLength={4} maxLength={8} name="confirmation" pattern="[0-9]{4,8}" required type="password" />
          </label>
          <label className={styles.field}>
            <span>Authenticator app code</span>
            <input autoComplete="one-time-code" inputMode="numeric" minLength={6} maxLength={6} name="authenticatorCode" pattern="[0-9]{6}" required type="text" />
          </label>
          <div className={styles.formActions}>
            <button className={styles.buttonPrimary} disabled={busy} type="submit">
              {busy ? "Updating..." : transactionPinConfigured ? "Change transaction PIN" : "Create transaction PIN"}
            </button>
          </div>
        </form>
      </section>

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Reset transaction PIN with security questions</h2>
        </div>
        {securityQuestions.length === 2 ? (
          <form className={styles.formStack} onSubmit={(event) => void resetTransactionPin(event)}>
            <label className={styles.field}>
              <span>{securityQuestions[0]}</span>
              <input autoComplete="off" name="securityAnswer1" required type="password" />
            </label>
            <label className={styles.field}>
              <span>{securityQuestions[1]}</span>
              <input autoComplete="off" name="securityAnswer2" required type="password" />
            </label>
            <label className={styles.field}>
              <span>New transaction PIN</span>
              <input autoComplete="off" inputMode="numeric" minLength={4} maxLength={8} name="pin" pattern="[0-9]{4,8}" required type="password" />
            </label>
            <label className={styles.field}>
              <span>Confirm new transaction PIN</span>
              <input autoComplete="off" inputMode="numeric" minLength={4} maxLength={8} name="confirmation" pattern="[0-9]{4,8}" required type="password" />
            </label>
            <div className={styles.formActions}>
              <button className={styles.buttonSecondary} disabled={busy} type="submit">
                Reset transaction PIN
              </button>
            </div>
          </form>
        ) : (
          <p className={styles.modalCopy}>Security questions are not configured for this account.</p>
        )}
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
