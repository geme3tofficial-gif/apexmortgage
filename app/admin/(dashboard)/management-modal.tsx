"use client";

import { useRouter } from "next/navigation";
import { currencyMinorUnits } from "@/lib/currencies";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import styles from "../admin.module.css";

type ManagedAccount = {
  id: string;
  accountNumber: string;
  accountType: string;
  currency: string;
  balance: string;
  spendingLimit: string | null;
  rewardPoints: string;
  homeLoanBalance: string;
  cashCardBalance: string;
  autoLoanBalance: string;
  spent: string;
  percentUsage: string | null;
  status: string;
  statusReason: string | null;
  verificationStatus: string;
  transferAccess: boolean;
  transferSuspended: boolean;
  transferSuspensionReason: string | null;
  hasVerificationDocument: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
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
    loginId: string;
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
    dateOfBirth: string | null;
    profileImageOnFile: boolean;
    createdAt: string;
    updatedAt: string;
    accounts: ManagedAccount[];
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
  emailConfigured: boolean;
  supabaseAdminConfigured: boolean;
  adjustmentNotifications: AdjustmentNotification[];
};

type AccountAction = "deactivate" | "remove_login";
type ManagementTab = "profile" | "accounts" | "funding" | "activity" | "actions";

const managementTabs: Array<{ id: ManagementTab; label: string }> = [
  { id: "profile", label: "Profile" },
  { id: "accounts", label: "Accounts" },
  { id: "funding", label: "Funding" },
  { id: "activity", label: "Activity" },
  { id: "actions", label: "Account actions" },
];

const accountActionCopy: Record<
  AccountAction,
  { label: string; description: string; confirmation: string }
> = {
  deactivate: {
    label: "Deactivate sign-in (reversible)",
    description:
      "Blocks sign-in while retaining the profile, accounts, and financial history.",
    confirmation: "DEACTIVATE",
  },
  remove_login: {
    label: "Remove sign-in identity",
    description:
      "Permanently removes the Supabase login. The profile, accounts, and financial history remain.",
    confirmation: "REMOVE LOGIN",
  },
};

function isAccountAction(value: string): value is AccountAction {
  return value === "deactivate" || value === "remove_login";
}

function getClosureTransferTargets(
  account: ManagedAccount,
  accounts: ManagedAccount[],
) {
  return accounts.filter(
    (candidate) =>
      candidate.id !== account.id &&
      candidate.currency.trim() === account.currency.trim() &&
      !candidate.isDemo &&
      candidate.status === "ACTIVE" &&
      candidate.verificationStatus === "VERIFIED" &&
      candidate.transferAccess &&
      !candidate.transferSuspended,
  );
}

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
  const [fundingAccountId, setFundingAccountId] = useState("");
  const [reviewStatuses, setReviewStatuses] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<ManagementTab>(
    focusAccountId ? "accounts" : "profile",
  );
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [accountAction, setAccountAction] =
    useState<AccountAction>("deactivate");
  const fundingAccounts =
    data?.user.accounts.filter(
      (account) =>
        account.status === "ACTIVE" && account.verificationStatus === "VERIFIED",
    ) ?? [];
  const selectedFundingAccount =
    fundingAccounts.find((account) => account.id === fundingAccountId) ??
    fundingAccounts[0];
  const fundingMinorUnits = selectedFundingAccount
    ? currencyMinorUnits(selectedFundingAccount.currency)
    : 2;
  const fundingIncrement = 1 / 10 ** fundingMinorUnits;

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
    };
  }, [router, userId]);

  useEffect(() => {
    if (!data || !focusAccountId || activeTab !== "accounts") return;
    document
      .getElementById(`managed-account-${focusAccountId}`)
      ?.scrollIntoView({ block: "start" });
  }, [activeTab, data, focusAccountId]);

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
            transferAccess: form.get("transferAccess") === "on",
            transferSuspended: form.get("transferSuspended") === "on",
            closureDestinationAccountId: form.get("closureDestinationAccountId"),
            reason: form.get("reason"),
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save this account review.");
      }
      const savedStatus = form.get("status");
      if (typeof savedStatus === "string") {
        setReviewStatuses((current) => ({
          ...current,
          [account.id]: savedStatus,
        }));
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

  async function changeAccountMode(
    event: FormEvent<HTMLFormElement>,
    account: ManagedAccount,
  ) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(`mode:${account.id}`);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/accounts/${encodeURIComponent(account.id)}/mode`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isDemo: !account.isDemo,
            reason: form.get("reason"),
          }),
        },
      );
      const result = (await response.json()) as {
        changed?: boolean;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not change this account mode.");
      }

      formElement.reset();
      setMessage(
        result.changed
          ? "Account mode changed, transfer access disabled, and the change audited."
          : "Account mode was already up to date; no change was needed.",
      );
      await refreshAll().catch(() => {
        setError("Mode change was saved and audited, but account details could not refresh.");
      });
    } catch (modeError) {
      setError(
        modeError instanceof Error
          ? modeError.message
          : "Could not change this account mode.",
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
        customerNotificationId?: string;
        notification?: { id: string; status: string; error: string | null };
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not adjust this demo balance.");
      }
      formElement.reset();
      setMessage(
        result.notification?.status === "SENT"
          ? "Balance adjusted, audited, and customer notified in app and by email."
          : "Balance adjusted, audited, and an in-app customer notification created.",
      );
      if (result.notification && result.notification.status !== "SENT") {
        setError(
          result.notification?.error ??
            "The optional email was not confirmed. The in-app notification was recorded.",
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

  async function fundAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy("funding");
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}/funding`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accountId: form.get("accountId"),
            direction: form.get("direction"),
            amount: form.get("amount"),
            description: form.get("description"),
          }),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        customerNotificationId?: string;
        notification?: { status: string; error: string | null };
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not apply this account funding.");
      }

      formElement.reset();
      setMessage(
        result.notification?.status === "SENT"
          ? "Balance updated, ledger recorded, and customer notified in app and by email."
          : "Balance updated, ledger recorded, and an in-app customer notification created.",
      );
      if (result.notification && result.notification.status !== "SENT") {
        setError(
          result.notification?.error ??
            "The optional email was not confirmed. The in-app notification was recorded.",
        );
      }
      await refreshAll().catch(() => {
        setError("Funding was saved, but the management view could not refresh.");
      });
    } catch (fundingError) {
      setError(
        fundingError instanceof Error
          ? fundingError.message
          : "Could not apply this account funding.",
      );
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

  async function applyAccountAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const action = form.get("action");
    const reason = form.get("reason");
    const confirmation = form.get("confirmation");

    if (typeof action !== "string" || !isAccountAction(action)) {
      setError("Choose a supported account action.");
      return;
    }

    setBusy("account-action");
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, reason, confirmation }),
        },
      );
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Could not apply this account action.");
      }

      try {
        await refreshAll();
      } catch {
        setError(
          "The action was applied and the user was notified, but the management view could not refresh.",
        );
        return;
      }

      onClose();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not apply this account action.",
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
  };

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex: number;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % managementTabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + managementTabs.length) % managementTabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = managementTabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    setActiveTab(managementTabs[nextIndex].id);
    tabButtonRefs.current[nextIndex]?.focus();
  }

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
            <nav
              aria-label="User management sections"
              aria-orientation="horizontal"
              className={styles.managementTabs}
              role="tablist"
            >
              {managementTabs.map((tab, index) => (
                <button
                  aria-controls={`management-panel-${tab.id}`}
                  aria-selected={activeTab === tab.id}
                  className={styles.managementTab}
                  id={`management-tab-${tab.id}`}
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  ref={(element) => {
                    tabButtonRefs.current[index] = element;
                  }}
                  role="tab"
                  tabIndex={activeTab === tab.id ? 0 : -1}
                  type="button"
                >
                  {tab.label}
                </button>
              ))}
            </nav>
            <div
              aria-labelledby="management-tab-profile"
              className={styles.managementTabPanel}
              hidden={activeTab !== "profile"}
              id="management-panel-profile"
              role="tabpanel"
              tabIndex={0}
            >
            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>User details</h3>
                  <p>Profile identifiers, contact details, and account history.</p>
                </div>
              </div>
              <dl className={styles.detailGrid}>
                <Detail label="User ID" value={data.user.id} />
                <Detail label="Login ID" value={data.user.loginId} />
                <Detail label="Email" value={data.email ?? "Not available"} />
                <Detail
                  label="Date of birth"
                  value={data.user.dateOfBirth ?? "Not provided"}
                />
                <Detail
                  label="Profile photo"
                  value={data.user.profileImageOnFile ? "On file" : "Not provided"}
                />
                <Detail
                  label="Profile created"
                  value={formatDate(data.user.createdAt)}
                />
                <Detail
                  label="Profile last updated"
                  value={formatDate(data.user.updatedAt)}
                />
                <Detail
                  label="Sign-in status"
                  value={
                    data.security.lockReason === "ADMIN_LOGIN_REMOVED"
                      ? "Login removed"
                      : data.security.lockReason === "ADMIN_ACCOUNTS_CLOSED"
                        ? "Accounts closed"
                        : data.security.lockedAt
                          ? "Locked"
                          : "Unlocked"
                  }
                />
                <Detail
                  label="Failed sign-in attempts"
                  value={String(data.security.failedLoginCount)}
                />
                <Detail
                  label="Last sign-in country"
                  value={data.security.lastCountryCode ?? "Not recorded"}
                />
              </dl>
            </section>

            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Profile details</h3>
                  <p>Changes require a reason and are added to the audit log.</p>
                </div>
                {data.security.lockedAt &&
                  !["ADMIN_LOGIN_REMOVED", "ADMIN_ACCOUNTS_CLOSED"].includes(
                    data.security.lockReason ?? "",
                  ) && (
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
            </div>

            <div
              aria-labelledby="management-tab-accounts"
              className={styles.managementTabPanel}
              hidden={activeTab !== "accounts"}
              id="management-panel-accounts"
              role="tabpanel"
              tabIndex={0}
            >
            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Accounts and review controls</h3>
                  <p>
                    Status, verification, and transfer-access changes are
                    reason-required and audited. Eligible wallet transfers are
                    queued for administrator approval; demo balance adjustments
                    are emailed to the user.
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
                            {account.accountType.toLowerCase()} · Account{" "}
                            {account.accountNumber}
                          </h3>
                          <p>
                            <span>
                              {account.isDemo ? "Demo account" : "Non-demo account"}
                            </span>
                            <strong>
                              {account.currency} {account.balance}
                            </strong>
                          </p>
                        </div>
                        <div className={styles.statusGroup}>
                          <StatusBadge value={account.status} />
                          <StatusBadge value={account.verificationStatus} />
                        </div>
                      </div>
                      <dl className={styles.detailGrid}>
                        <Detail
                          label="Account ID"
                          value={account.accountNumber}
                        />
                        <Detail
                          label="Account record ID"
                          value={account.id}
                        />
                        <Detail
                          label="Spending limit"
                          value={
                            account.spendingLimit === null
                              ? "Not set"
                              : `${account.currency} ${account.spendingLimit}`
                          }
                        />
                        <Detail
                          label="Reward points"
                          value={account.rewardPoints}
                        />
                        <Detail
                          label="Home loan balance"
                          value={`${account.currency} ${account.homeLoanBalance}`}
                        />
                        <Detail
                          label="Cash card balance"
                          value={`${account.currency} ${account.cashCardBalance}`}
                        />
                        <Detail
                          label="Auto loan balance"
                          value={`${account.currency} ${account.autoLoanBalance}`}
                        />
                        <Detail
                          label="Spent"
                          value={`${account.currency} ${account.spent}`}
                        />
                        <Detail
                          label="Usage"
                          value={
                            account.percentUsage === null
                              ? "Not recorded"
                              : `${account.percentUsage}%`
                          }
                        />
                        <Detail
                          label="Transfer access"
                          value={account.transferAccess ? "Enabled" : "Disabled"}
                        />
                        <Detail
                          label="Outgoing transfers"
                          value={
                            account.transferSuspended
                              ? `Suspended${account.transferSuspensionReason ? `: ${account.transferSuspensionReason}` : ""}`
                              : "Available"
                          }
                        />
                        <Detail
                          label="Verification document"
                          value={
                            account.hasVerificationDocument
                              ? "On file"
                              : "Not provided"
                          }
                        />
                        <Detail
                          label="Account mode"
                          value={account.isDemo ? "Demo" : "Live"}
                        />
                        <Detail
                          label="Status reason"
                          value={account.statusReason ?? "None"}
                        />
                        <Detail
                          label="Account created"
                          value={formatDate(account.createdAt)}
                        />
                        <Detail
                          label="Account last updated"
                          value={formatDate(account.updatedAt)}
                        />
                      </dl>
                      <form
                        className={styles.modeForm}
                        key={`${account.id}-${account.isDemo}-${account.balance}`}
                        onSubmit={(event) => void changeAccountMode(event, account)}
                      >
                        <p className={styles.inlineNotice}>
                          Mode changes require a zero balance, are audited, and
                          disable wallet transfer access. Access must be
                          re-enabled separately after review.
                        </p>
                        <label>
                          <span>Reason for mode change</span>
                          <input
                            maxLength={500}
                            minLength={8}
                            name="reason"
                            required
                          />
                        </label>
                        <button
                          className={styles.primaryButton}
                          disabled={busy !== "" || Number(account.balance) !== 0}
                          type="submit"
                        >
                          {busy === `mode:${account.id}`
                            ? "Saving..."
                            : `Switch to ${account.isDemo ? "live" : "demo"} mode`}
                        </button>
                      </form>
                      <form
                        className={styles.reviewForm}
                        key={`${account.id}-${account.status}-${account.verificationStatus}-${account.transferAccess}-${account.transferSuspended}-${account.balance}-${account.isDemo}`}
                        onSubmit={(event) => void reviewAccount(event, account)}
                      >
                        <label>
                          <span>Account status</span>
                          <select
                            defaultValue={account.status}
                            name="status"
                            onChange={(event) =>
                              setReviewStatuses((current) => ({
                                ...current,
                                [account.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="ACTIVE">Active</option>
                            <option value="RESTRICTED">Restricted / frozen</option>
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
                        <div className={styles.reviewToggleGroup}>
                          <label className={styles.reviewToggle}>
                            <input
                              defaultChecked={account.transferAccess}
                              name="transferAccess"
                              type="checkbox"
                            />
                            <span>Enable transfer access</span>
                          </label>
                          <label className={styles.reviewToggle}>
                            <input
                              defaultChecked={account.transferSuspended}
                              name="transferSuspended"
                              type="checkbox"
                            />
                            <span>Suspend wallet transfers (send and receive)</span>
                          </label>
                        </div>
                        {(reviewStatuses[account.id] ?? account.status) ===
                          "CLOSED" &&
                          Number(account.balance) > 0 &&
                          (account.isDemo ? (
                            <p className={styles.inlineNotice}>
                              Demo funds cannot be transferred to a live account.
                              Reduce this demo balance to zero before closing it.
                            </p>
                          ) : (
                            <>
                              <label className={styles.reasonField}>
                                <span>
                                  Transfer full balance to an eligible live account
                                </span>
                                <select
                                  defaultValue=""
                                  name="closureDestinationAccountId"
                                  required
                                >
                                  <option value="">Choose destination account</option>
                                  {getClosureTransferTargets(
                                    account,
                                    data.user.accounts,
                                  ).map((candidate) => (
                                    <option key={candidate.id} value={candidate.id}>
                                      {candidate.accountType.toLowerCase()} ·{" "}
                                      {candidate.currency} · account ending{" "}
                                      {candidate.accountNumber.slice(-4)}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {getClosureTransferTargets(
                                account,
                                data.user.accounts,
                              ).length === 0 && (
                                <p className={styles.inlineNotice}>
                                  No eligible same-currency live account is available
                                  for this customer.
                                </p>
                              )}
                            </>
                          ))}
                        <p className={styles.inlineNotice}>
                          Closing a funded live account transfers its full balance
                          to the selected active, verified live account in the same
                          currency. Demo balances must be reduced to zero.
                          Restricted status blocks account activity; transfer
                          suspension separately blocks wallet transfers.
                        </p>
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
                          disabled={
                            busy !== "" ||
                            ((reviewStatuses[account.id] ?? account.status) ===
                              "CLOSED" &&
                              Number(account.balance) > 0 &&
                              (account.isDemo ||
                                getClosureTransferTargets(
                                  account,
                                  data.user.accounts,
                                ).length === 0))
                          }
                          type="submit"
                        >
                          {busy === `review:${account.id}`
                            ? "Saving..."
                            : (reviewStatuses[account.id] ?? account.status) ===
                                "CLOSED" && Number(account.balance) > 0
                              ? "Transfer balance & close"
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
                              min={1 / 10 ** currencyMinorUnits(account.currency)}
                              name="amount"
                              required
                              step={1 / 10 ** currencyMinorUnits(account.currency)}
                              type="number"
                            />
                          </label>
                          <label className={styles.reasonField}>
                            <span>Adjustment reason</span>
                            <input
                              maxLength={500}
                              minLength={8}
                              name="reason"
                              required
                            />
                          </label>
                          <button
                            className={styles.primaryButton}
                            disabled={busy !== ""}
                            type="submit"
                          >
                            {busy === `adjust:${account.id}`
                              ? "Saving..."
                              : "Apply and notify"}
                          </button>
                          {!data.emailConfigured && (
                            <p className={styles.inlineNotice}>
                              Email is not configured. The in-app notification
                              will still be created.
                            </p>
                          )}
                        </form>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
            </div>

            <div
              aria-labelledby="management-tab-funding"
              className={styles.managementTabPanel}
              hidden={activeTab !== "funding"}
              id="management-panel-funding"
              role="tabpanel"
              tabIndex={0}
            >
              <section className={styles.modalSection}>
                <div className={styles.panelHeading}>
                  <div>
                    <h3>Direct account funding</h3>
                    <p>
                      Credit or debit a customer account. Each change updates the ledger,
                      is audited, and creates a customer notification. Email is optional.
                    </p>
                  </div>
                </div>
                {!data.emailConfigured && (
                  <p className={styles.inlineNotice}>
                    Email is not configured. The in-app notification will still be created.
                  </p>
                )}
                {fundingAccounts.length === 0 && (
                  <p className={styles.inlineNotice}>
                    Funding is available only for active, verified customer accounts.
                  </p>
                )}
                <form className={styles.directFundingForm} onSubmit={fundAccount}>
                  <label className={styles.loginField}>
                    <span>Customer account</span>
                    <select
                      name="accountId"
                      onChange={(event) => setFundingAccountId(event.target.value)}
                      required
                      value={selectedFundingAccount?.id ?? ""}
                    >
                      {fundingAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.accountType.toLowerCase()} · {account.currency} ·
                          {" "}•••• {account.accountNumber.slice(-4)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.loginField}>
                    <span>Action</span>
                    <select name="direction">
                      <option value="CREDIT">Deposit / credit</option>
                      <option value="DEBIT">Debit / withdrawal</option>
                    </select>
                  </label>
                  <label className={styles.loginField}>
                    <span>Amount</span>
                    <input
                      inputMode="decimal"
                      max="99999999999999999.99"
                      min={fundingIncrement}
                      name="amount"
                      required
                      step={fundingIncrement}
                      type="number"
                    />
                  </label>
                  <label className={`${styles.loginField} ${styles.fundingDescription}`}>
                    <span>Description emailed to the user</span>
                    <textarea maxLength={500} minLength={8} name="description" required />
                  </label>
                  <button
                    className={styles.primaryButton}
                    disabled={
                      busy !== "" ||
                      fundingAccounts.length === 0
                    }
                    type="submit"
                  >
                    {busy === "funding" ? "Applying..." : "Apply and notify"}
                  </button>
                </form>
              </section>
            </div>

            <div
              aria-labelledby="management-tab-activity"
              className={styles.managementTabPanel}
              hidden={activeTab !== "activity"}
              id="management-panel-activity"
              role="tabpanel"
              tabIndex={0}
            >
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

            <section className={styles.modalSection}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Recent admin activity</h3>
                  <p>Latest audited profile and account changes.</p>
                </div>
              </div>
              {data.auditLogs.length === 0 ? (
                <p className={styles.emptyState}>No admin activity recorded.</p>
              ) : (
                <ul className={styles.notificationList}>
                  {data.auditLogs.map((entry, index) => (
                    <li key={`${entry.createdAt}-${entry.action}-${index}`}>
                      <div>
                        <strong>{entry.action.replaceAll("_", " ").toLowerCase()}</strong>
                        <span>
                          {entry.changedFields ?? "Account status or balance updated"}
                        </span>
                        <span>Reason: {entry.reason}</span>
                      </div>
                      <time dateTime={entry.createdAt}>
                        {formatDate(entry.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            </div>

            <div
              aria-labelledby="management-tab-actions"
              className={styles.managementTabPanel}
              hidden={activeTab !== "actions"}
              id="management-panel-actions"
              role="tabpanel"
              tabIndex={0}
            >
            <section className={`${styles.modalSection} ${styles.accountActionSection}`}>
              <div className={styles.panelHeading}>
                <div>
                  <h3>Account actions</h3>
                  <p>
                    Choose an action, enter a reason, then confirm. The user is
                    notified by email before access changes.
                  </p>
                </div>
              </div>
              <form className={styles.accountActionForm} onSubmit={applyAccountAction}>
                <label className={styles.loginField}>
                  <span>Choose an action</span>
                  <select
                    name="action"
                    onChange={(event) => {
                      if (isAccountAction(event.target.value)) {
                        setAccountAction(event.target.value);
                      }
                    }}
                    value={accountAction}
                  >
                    {Object.entries(accountActionCopy).map(([value, details]) => (
                      <option key={value} value={value}>
                        {details.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className={styles.actionDescription}>
                  {accountActionCopy[accountAction].description}
                </p>
                {!data.email && (
                  <p className={styles.inlineNotice}>
                    No user email is available; no action can be applied without
                    notifying the affected user.
                  </p>
                )}
                {!data.emailConfigured && (
                  <p className={styles.inlineNotice}>
                    Configure Resend email delivery before applying account
                    actions.
                  </p>
                )}
                {accountAction !== "deactivate" &&
                  !data.supabaseAdminConfigured && (
                    <p className={styles.inlineNotice}>
                      Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY on the
                      server to remove a login identity.
                    </p>
                  )}
                <label className={styles.loginField}>
                  <span>Reason for this action</span>
                  <textarea maxLength={500} minLength={8} name="reason" required />
                </label>
                <label className={styles.loginField}>
                  <span>
                    Type {accountActionCopy[accountAction].confirmation} to
                    confirm
                  </span>
                  <input
                    autoComplete="off"
                    name="confirmation"
                    required
                  />
                </label>
                <button
                  className={styles.dangerButton}
                  disabled={
                    busy !== "" ||
                    !data.email ||
                    !data.emailConfigured ||
                    (accountAction !== "deactivate" &&
                      !data.supabaseAdminConfigured)
                  }
                  type="submit"
                >
                  {busy === "account-action"
                    ? "Applying..."
                    : "Apply account action"}
                </button>
              </form>
            </section>
            </div>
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

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.detailItem}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
