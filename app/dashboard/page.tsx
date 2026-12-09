"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./dashboard.module.css";

type DashboardData = {
  user: { firstName: string; lastName: string };
  security: { locked: boolean; lockReason: string | null };
  demoActionsEnabled: boolean;
  accounts: Array<{
    id: string;
    accountNumberLastFour: string;
    accountType: string;
    currency: string;
    balance: string;
    status: string;
    verificationStatus: string;
    transferAccess: boolean;
    isDemo: boolean;
  }>;
  transactions: Array<{
    id: string;
    type: string;
    reason: string;
    createdAt: string;
    entries: Array<{
      direction: string;
      amount: string;
      currency: string;
      accountNumberLastFour: string;
    }>;
  }>;
};

export default function CustomerDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  const loadDashboard = useCallback(async () => {
    const response = await fetch("/api/account/dashboard", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load your account dashboard.");
    setData((await response.json()) as DashboardData);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/account/dashboard", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load your account dashboard.");
        return (await response.json()) as DashboardData;
      })
      .then((result) => {
        if (active && result) setData(result);
      })
      .catch(() => {
        if (active) setError("Could not load your account dashboard. Try again.");
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function submitAction(
    event: FormEvent<HTMLFormElement>,
    action: "funding" | "transfer",
    accountId: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(`${action}:${accountId}`);
    setError("");
    setMessage("");
    const body =
      action === "funding"
        ? { accountId, amount: formData.get("amount") }
        : {
            sourceAccountId: accountId,
            destinationAccountNumber: formData.get("destinationAccountNumber"),
            amount: formData.get("amount"),
            reason: formData.get("reason"),
          };

    try {
      const response = await fetch(`/api/account/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? `Could not complete demo ${action}.`);
      form.reset();
      setMessage(
        action === "funding"
          ? "Simulated demo funds added."
          : "Demo transfer recorded.",
      );
      await loadDashboard();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : `Could not complete demo ${action}.`,
      );
    } finally {
      setBusy("");
    }
  }

  async function signOut() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      setError("Could not sign out. Please try again.");
      return;
    }
    router.replace("/login");
  }

  if (!data) {
    return (
      <main className={styles.page}>
        <p role={error ? "alert" : undefined}>{error || "Loading your dashboard..."}</p>
        {error && <button onClick={() => void loadDashboard()} type="button">Retry</button>}
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link className={styles.brand} href="/">Apex Mortgage</Link>
          <p>Personal banking overview</p>
        </div>
        <button className={styles.secondaryButton} onClick={() => void signOut()} type="button">
          Sign out
        </button>
      </header>
      <section className={styles.welcome}>
        <p className={styles.eyebrow}>Your accounts</p>
        <h1>Welcome, {data.user.firstName}</h1>
        <p>Review your account balances, activity, and access status.</p>
      </section>
      {data.security.locked && (
        <p className={styles.alert} role="alert">
          Access is locked for security review. Contact support. {data.security.lockReason ?? ""}
        </p>
      )}
      {!data.demoActionsEnabled && (
        <p className={styles.notice}>
          Funding and transfers are unavailable. This account is not an enabled development demo account.
        </p>
      )}
      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      <section aria-label="Accounts" className={styles.accountGrid}>
        {data.accounts.length === 0 ? (
          <article className={styles.card}><p>No accounts are linked to your profile.</p></article>
        ) : data.accounts.map((account) => (
          <article className={styles.card} key={account.id}>
            <div className={styles.accountHeading}>
              <div>
                <p className={styles.accountType}>{account.accountType.toLowerCase()} account</p>
                <p className={styles.accountNumber}>Ending in {account.accountNumberLastFour}</p>
              </div>
              <span className={styles.badge}>{account.status.toLowerCase()}</span>
            </div>
            <p className={styles.balanceLabel}>Available balance</p>
            <p className={styles.balance}>{account.currency} {Number(account.balance).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className={styles.verification}>Verification: {account.verificationStatus.toLowerCase()}</p>
            {data.demoActionsEnabled && account.isDemo && account.transferAccess && account.status === "ACTIVE" && (
              <div className={styles.actions}>
                <form onSubmit={(event) => void submitAction(event, "funding", account.id)}>
                  <h2>Simulated funding</h2>
                  <label>Amount<input max="10000" min="0.01" name="amount" required step="0.01" type="number" /></label>
                  <button disabled={busy !== ""} type="submit">{busy === `funding:${account.id}` ? "Processing..." : "Add demo funds"}</button>
                </form>
                <form onSubmit={(event) => void submitAction(event, "transfer", account.id)}>
                  <h2>Demo transfer</h2>
                  <label>Recipient account number<input autoComplete="off" maxLength={34} minLength={8} name="destinationAccountNumber" required /></label>
                  <label>Amount<input max="10000" min="0.01" name="amount" required step="0.01" type="number" /></label>
                  <label>Reason<input maxLength={500} minLength={8} name="reason" required /></label>
                  <button disabled={busy !== ""} type="submit">{busy === `transfer:${account.id}` ? "Processing..." : "Transfer demo funds"}</button>
                </form>
              </div>
            )}
          </article>
        ))}
      </section>
      <section className={styles.card}>
        <div className={styles.sectionHeading}>
          <div><p className={styles.eyebrow}>Ledger</p><h2>Recent activity</h2></div>
        </div>
        {data.transactions.length === 0 ? (
          <p className={styles.empty}>No recent transactions.</p>
        ) : (
          <div className={styles.transactionList}>
            {data.transactions.map((transaction) => (
              <article key={transaction.id}>
                <div>
                  <strong>{transaction.type.replaceAll("_", " ").toLowerCase()}</strong>
                  <span>{transaction.reason}</span>
                </div>
                <div>
                  {transaction.entries.map((entry, index) => (
                    <span key={`${transaction.id}-${index}`}>
                      {entry.direction.toLowerCase()} {entry.currency} {entry.amount} · account ending {entry.accountNumberLastFour}
                    </span>
                  ))}
                </div>
                <time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time>
              </article>
            ))}
          </div>
        )}
      </section>
      <p className={styles.disclaimer}>
        Demo funding and transfers only simulate ledger activity in the development environment. No real money is moved.
      </p>
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
