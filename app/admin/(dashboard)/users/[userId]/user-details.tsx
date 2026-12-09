"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import styles from "../../../admin.module.css";

type UserDetails = {
  user: {
    id: string;
    firstName: string;
    lastName: string;
    countryCode: string | null;
    phoneNumber: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    address: string | null;
    zipCode: string | null;
    accounts: Array<{
      id: string;
      accountNumberLastFour: string;
      accountType: string;
      currency: string;
      balance: string;
      status: string;
      verificationStatus: string;
      isDemo: boolean;
    }>;
  };
  email: string | null;
  security: {
    failedLoginCount: number;
    lockedAt: string | null;
    lockReason: string | null;
    lastCountryCode: string | null;
  };
  auditLogs: Array<{
    action: string;
    changedFields: string | null;
    reason: string;
    createdAt: string;
  }>;
};

const editableFields = [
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

export default function AdminUserDetails() {
  const params = useParams<{ userId: string }>();
  const userId = params.userId;
  const router = useRouter();
  const [data, setData] = useState<UserDetails | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const loadUser = useCallback(async () => {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      cache: "no-store",
    });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load this user.");
    setData((await response.json()) as UserDetails);
    setError("");
  }, [router, userId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { cache: "no-store" })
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
    };
  }, [router, userId]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSaving(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    const reason = form.get("reason");
    const updates = Object.fromEntries(
      editableFields.map(([key]) => [key, form.get(key)]),
    );
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...updates, reason }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save profile.");
      await loadUser();
      setMessage("Profile changes saved and audited.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function unlockAccount() {
    const reason = window.prompt("Enter the reason for unlocking this account:");
    if (!reason) return;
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
      setError(result.error ?? "Could not unlock this account.");
      return;
    }
    await loadUser();
    setMessage("Sign-in lock cleared and recorded in the audit log.");
  }

  if (!data) {
    return (
      <div className={styles.loading} role={error ? "alert" : undefined}>
        {error || "Loading user profile..."}
        {error && <button onClick={() => void loadUser()} type="button">Retry</button>}
      </div>
    );
  }

  const { user, security } = data;
  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}><Link href="/admin/users">Users</Link> / Profile</p>
          <h1>{user.firstName} {user.lastName}</h1>
          <p>{data.email ?? "Email unavailable"} · {user.id}</p>
        </div>
        {security.lockedAt && (
          <button className={styles.primaryButton} onClick={() => void unlockAccount()} type="button">
            Unlock sign-in
          </button>
        )}
      </div>
      {security.lockedAt && (
        <p className={styles.formError} role="status">
          Locked: {security.lockReason ?? "Manual review required"} · {security.failedLoginCount} failed attempts
        </p>
      )}
      {error && <p className={styles.formError} role="alert">{error}</p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><h2>Profile information</h2><p>Every profile edit requires a reason and is audited.</p></div>
        </div>
        <form className={styles.profileForm} onSubmit={saveProfile}>
          {editableFields.map(([key, label]) => (
            <label className={styles.loginField} key={key}>
              <span>{label}</span>
              <input
                defaultValue={user[key] ?? ""}
                maxLength={255}
                name={key}
                required={key === "firstName" || key === "lastName"}
              />
            </label>
          ))}
          <label className={`${styles.loginField} ${styles.reasonField}`}>
            <span>Reason for edit</span>
            <input maxLength={500} minLength={8} name="reason" required />
          </label>
          <button className={styles.primaryButton} disabled={saving} type="submit">
            {saving ? "Saving..." : "Save profile"}
          </button>
        </form>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Accounts</h2><p>Account identifiers are masked.</p></div></div>
        {user.accounts.length === 0 ? <p className={styles.emptyState}>No accounts.</p> : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead><tr><th>Account</th><th>Balance</th><th>Status</th><th>Verification</th><th>Mode</th></tr></thead>
              <tbody>{user.accounts.map((account) => (
                <tr key={account.id}>
                  <td>{account.accountType.toLowerCase()} · ending {account.accountNumberLastFour}</td>
                  <td>{account.currency} {account.balance}</td>
                  <td>{account.status.toLowerCase()}</td>
                  <td>{account.verificationStatus.toLowerCase()}</td>
                  <td>{account.isDemo ? "Demo" : "Live"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Recent profile activity</h2><p>Latest 10 audited changes.</p></div></div>
        {data.auditLogs.length === 0 ? <p className={styles.emptyState}>No profile activity.</p> : (
          <ul className={styles.activityList}>
            {data.auditLogs.map((entry, index) => (
              <li key={`${entry.createdAt}-${index}`}>
                <div><strong>{entry.action.replaceAll("_", " ").toLowerCase()}</strong><span>{entry.changedFields ?? ""} · {entry.reason}</span></div>
                <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
