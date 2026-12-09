"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import styles from "../admin.module.css";

type ManagedAccount = {
  id: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  status: string;
  verificationStatus: string;
  transferAccess: boolean;
  isDemo: boolean;
};

type AdjustmentNotification = {
  id: string;
  accountId: string;
  accountNumberLastFour: string;
  direction: string;
  amount: string;
  previousBalance: string;
  newBalance: string;
  reason: string;
  status: string;
  failureMessage: string | null;
  createdAt: string;
};

type UserDetails = {
  user: {
    id: string;
    firstName: string;
    lastName: string;
    countryCode: string | null;
    phoneNumber: string | null;
    gender: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    address: string | null;
    zipCode: string | null;
    accounts: ManagedAccount[];
  };
  email: string | null;
  security: {
    failedLoginCount: number;
    lockedAt: string | null;
    lockReason: string | null;
  };
  emailConfigured: boolean;
  adjustmentNotifications: AdjustmentNotification[];
};

const profileFields = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["countryCode", "Phone country code"],
  ["phoneNumber", "Phone number"],
  ["gender", "Gender"],
  ["country", "Country"],
  ["state", "State / region"],
  ["city", "City"],
  ["address", "Address"],
  ["zipCode", "Postal code"],
] as const;

export default function ManagementModal({
  userId,
  focusAccountId,
  onClose,
  onUpdated,
}: {
  userId: string;
  focusAccountId?: string;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<UserDetails | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  const loadUser = useCallback(async () => {
    const response = await fetch(
      `/api/admin/users/${encodeURIComponent(userId)}`,
      { cache: "no-store" },
    );
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load this user.");
    setData((await response.json()) as UserDetails);
    setError("");
  }, [router, userId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();

    let active = true;
    fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load this user.");
        return (await response.json()) as UserDetails;
      })
      .then((result) => {
        if (active && result) setData(result);
      })
      .catch(() => {
        if (active) setError("Could not load this user. Try again.");
      });

    return () => {
      active = false;
      if (dialog?.open) dialog.close();
    };
  }, [router, userId]);

  useEffect(() => {
    if (!data || !focusAccountId) return;
    document
      .getElementById(`managed-account-${focusAccountId}`)
      ?.scrollIntoView({ block: "start" });
  }, [data, focusAccountId]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const updates = Object.fromEntries(
      profileFields.map(([key]) => [key, form.get(key)]),
    );
    setBusy("profile");
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...updates, reason: form.get("reason") }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save this profile.");
      }
      await refreshAll();
      setMessage("Profile changes saved and audited.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save this profile.",
      );
    } finally {
      setBusy("");
    }
  }

  async function reviewAccount(
    event: FormEvent<HTMLFormElement>,
    account: ManagedAccount,
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(`review:${account.id}`);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/accounts/${encodeURIComponent(account.id)}/review`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: form.get("status"),
            verificationStatus: form.get("verificationStatus"),
            reason: form.get("reason"),
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save this account review.");
      }
      await refreshAll();
      setMessage("Account review saved and audited.");
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : "Could not save this account review.",
      );
    } finally {
      setBusy("");
    }
  }

  async function adjustBalance(
    event: FormEvent<HTMLFormElement>,
    account: ManagedAccount,
  ) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(`adjust:${account.id}`);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/accounts/${encodeURIComponent(account.id)}/adjustments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            direction: form.get("direction"),
            amount: form.get("amount"),
            reason: form.get("reason"),
          }),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        notification?: { id: string; status: string; error: string | null };
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not adjust this demo balance.");
      }
      formElement.reset();
      if (result.notification?.status === "SENT") {
        setMessage("Balance adjusted, audited, and emailed to the user.");
      } else {
        setMessage("Balance adjusted and audited.");
        setError(
          result.notification?.error ??
            "The email notification is not confirmed. Check its status below.",
        );
      }
      await refreshAll().catch(() => {
        setError("Balance adjustment was saved, but the management view could not refresh.");
      });
    } catch (adjustmentError) {
      setError(
        adjustmentError instanceof Error
          ? adjustmentError.message
          : "Could not adjust this demo balance.",
      );
    } finally {
      setBusy("");
    }
  }

  async function retryEmail(notificationId: string) {
    setBusy(`email:${notificationId}`);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/adjustment-notifications/${encodeURIComponent(notificationId)}/retry`,
        { method: "POST" },
      );
      const result = (await response.json()) as {
        status?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not retry the notification.");
      }
      setMessage("Adjustment notification sent.");
      await refreshAll();
    } catch (retryError) {
      setError(
        retryError instanceof Error
          ? retryError.message
          : "Could not retry the notification.",
      );
      await loadUser().catch(() => {
        setError("Email retry failed and user details could not refresh.");
      });
    } finally {
      setBusy("");
    }
  }

  async function unlockUser() {
    const reason = window.prompt("Enter the reason for unlocking this account:");
    if (!reason) return;
    setBusy("unlock");
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not unlock sign-in.");
      }
      await refreshAll();
      setMessage("Sign-in lock cleared and audited.");
    } catch (unlockError) {
      setError(
        unlockError instanceof Error
          ? unlockError.message
          : "Could not unlock sign-in.",
      );
    } finally {
      setBusy("");
    }
  }

  async function refreshAll() {
    await loadUser();
    await onUpdated();
  }

  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  return (
    <dialog
      aria-labelledby="management-modal-title"
      className={styles.managementDialog}
      onClose={onClose}
      ref={dialogRef}
    >
      <header className={styles.managementHeader}>
        <div>
          <p className={styles.eyebrow}>User management</p>
          <h2 id="management-modal-title">
            {data
              ? `${data.user.firstName} ${data.user.lastName}`
              : "Loading user"}
          </h2>
          <p>{data?.email ?? (data ? "No Supabase Auth email found" : "")}</p>
        </div>
        <button
          aria-label="Close user management"
          className={styles.modalClose}
          onClick={close}
          type="button"
        >
          ×
        </button>
      </header>
      <div className={styles.managementBody}>
        {error && <p className={styles.formError} role="alert">{error}</p>}
        {message && (
          <p className={styles.successMessage} role="status">{message}</p>
        )}
        {!data ? (
          <p className={styles.loading}>
            {error || "Loading user details..."}
            {error && (
              <button onClick={() => void loadUser()} type="button">
                Retry
              </button>
            )}
          </p>
        ) : (
          <>
            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Profile details</h3>
                  <p>Changes require a reason and are added to the audit log.</p>
                </div>
                {data.security.lockedAt && (
                  <button
                    className={styles.secondaryButton}
                    disabled={busy !== ""}
                    onClick={() => void unlockUser()}
                    type="button"
                  >
                    Unlock sign-in
                  </button>
                )}
              </div>
              {data.security.lockedAt && (
                <p className={styles.lockNotice}>
                  {data.security.lockReason ?? "Locked for review"} ·{" "}
                  {data.security.failedLoginCount} failed attempts
                </p>
              )}
              <form className={styles.profileForm} onSubmit={saveProfile}>
                {profileFields.map(([key, label]) => (
                  <label className={styles.loginField} key={key}>
                    <span>{label}</span>
                    <input
                      defaultValue={data.user[key] ?? ""}
                      maxLength={255}
                      name={key}
                      required={key === "firstName" || key === "lastName"}
                    />
                  </label>
                ))}
                <label className={`${styles.loginField} ${styles.reasonField}`}>
                  <span>Reason for profile change</span>
                  <input maxLength={500} minLength={8} name="reason" required />
                </label>
                <button
                  className={styles.primaryButton}
                  disabled={busy !== ""}
                  type="submit"
                >
                  {busy === "profile" ? "Saving..." : "Save profile"}
                </button>
              </form>
            </section>

            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Accounts and review controls</h3>
                  <p>
                    Balance credits and debits are demo-only, reason-required,
                    and emailed to the user.
                  </p>
                </div>
              </div>
              {data.user.accounts.length === 0 ? (
                <p className={styles.emptyState}>No accounts are linked.</p>
              ) : (
                <div className={styles.managedAccounts}>
                  {data.user.accounts.map((account) => (
                    <article
                      className={styles.managedAccount}
                      id={`managed-account-${account.id}`}
                      key={account.id}
                    >
                      <div className={styles.accountSummary}>
                        <div>
                          <h3>
                            {account.accountType.toLowerCase()} · ending{" "}
                            {account.accountNumberLastFour}
                          </h3>
                          <p>
                            {account.isDemo ? "Demo account" : "Non-demo account"}{" "}
                            · {account.currency} {account.balance}
                          </p>
                        </div>
                        <div className={styles.statusGroup}>
                          <StatusBadge value={account.status} />
                          <StatusBadge value={account.verificationStatus} />
                        </div>
                      </div>
                      <form
                        className={styles.reviewForm}
                        key={`${account.id}-${account.status}-${account.verificationStatus}`}
                        onSubmit={(event) => void reviewAccount(event, account)}
                      >
                        <label>
                          <span>Account status</span>
                          <select defaultValue={account.status} name="status">
                            <option value="ACTIVE">Active</option>
                            <option value="RESTRICTED">Restricted</option>
                            <option value="CLOSED">Closed</option>
                          </select>
                        </label>
                        <label>
                          <span>Verification</span>
                          <select
                            defaultValue={account.verificationStatus}
                            name="verificationStatus"
                          >
                            <option value="PENDING">Pending</option>
                            <option value="VERIFIED">Verified</option>
                            <option value="REJECTED">Rejected</option>
                          </select>
                        </label>
                        <label className={styles.reasonField}>
                          <span>Review reason</span>
                          <input
                            maxLength={500}
                            minLength={8}
                            name="reason"
                            placeholder="Reason for status or verification change"
                            required
                          />
                        </label>
                        <button
                          className={styles.primaryButton}
                          disabled={busy !== ""}
                          type="submit"
                        >
                          {busy === `review:${account.id}`
                            ? "Saving..."
                            : "Save review"}
                        </button>
                      </form>
                      {account.isDemo && account.status !== "CLOSED" && (
                        <form
                          className={styles.adjustmentForm}
                          onSubmit={(event) => void adjustBalance(event, account)}
                        >
                          <label>
                            <span>Balance action</span>
                            <select name="direction">
                              <option value="CREDIT">Credit</option>
                              <option value="DEBIT">Debit</option>
                            </select>
                          </label>
                          <label>
                            <span>Amount ({account.currency})</span>
                            <input
                              max="10000"
                              min="0.01"
                              name="amount"
                              required
                              step="0.01"
                              type="number"
                            />
                          </label>
                          <label className={styles.reasonField}>
                            <span>Reason included in email</span>
                            <input
                              maxLength={500}
                              minLength={8}
                              name="reason"
                              required
                            />
                          </label>
                          <button
                            className={styles.primaryButton}
                            disabled={
                              busy !== "" || !data.email || !data.emailConfigured
                            }
                            type="submit"
                          >
                            {busy === `adjust:${account.id}`
                              ? "Saving..."
                              : "Apply and email"}
                          </button>
                          {!data.email && (
                            <p className={styles.inlineNotice}>
                              No Auth email is linked. The balance will not be
                              changed until an email is available.
                            </p>
                          )}
                          {data.email && !data.emailConfigured && (
                            <p className={styles.inlineNotice}>
                              Resend is not configured. The balance will not be
                              changed.
                            </p>
                          )}
                        </form>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Adjustment email history</h3>
                  <p>Reasons and delivery statuses for recent balance changes.</p>
                </div>
              </div>
              {data.adjustmentNotifications.length === 0 ? (
                <p className={styles.emptyState}>No balance adjustments yet.</p>
              ) : (
                <ul className={styles.notificationList}>
                  {data.adjustmentNotifications.map((notification) => (
                    <li key={notification.id}>
                      <div>
                        <strong>
                          {notification.direction.toLowerCase()}{" "}
                          {notification.amount} {notification.status.toLowerCase()}
                        </strong>
                        <span>
                          Account ending {notification.accountNumberLastFour} ·
                          balance {notification.previousBalance} →{" "}
                          {notification.newBalance}
                        </span>
                        <span>Reason: {notification.reason}</span>
                        {notification.failureMessage && (
                          <span className={styles.formError}>
                            {notification.failureMessage}
                          </span>
                        )}
                      </div>
                      <div className={styles.notificationActions}>
                        <time dateTime={notification.createdAt}>
                          {formatDate(notification.createdAt)}
                        </time>
                        {notification.status === "FAILED" && (
                          <button
                            className={styles.secondaryButton}
                            disabled={busy !== ""}
                            onClick={() => void retryEmail(notification.id)}
                            type="button"
                          >
                            {busy === `email:${notification.id}`
                              ? "Retrying..."
                              : "Retry email"}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </dialog>
  );
}

function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`${styles.statusBadge} ${styles[`status${value}`] ?? ""}`}>
      {value.toLowerCase()}
    </span>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
