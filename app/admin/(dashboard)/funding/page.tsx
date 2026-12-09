"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

type FundingEntry = {
  direction: string;
  amount: string;
  accountId: string;
  accountNumberLastFour: string;
  currency: string;
  balance: string;
  userName: string;
  userEmail: string | null;
};
type FundingTransaction = {
  id: string;
  type: string;
  initiatedByEmail: string | null;
  adminActorEmail: string | null;
  reason: string;
  createdAt: string;
  notification: {
    id: string;
    status: string;
    failureMessage: string | null;
  } | null;
  entries: FundingEntry[];
};

export default function AdminFundingPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<FundingTransaction[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/funding", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load demo funding activity.");
    const result = (await response.json()) as { transactions: FundingTransaction[] };
    setTransactions(result.transactions);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/funding", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load demo funding activity.");
        return (await response.json()) as { transactions: FundingTransaction[] };
      })
      .then((result) => {
        if (active && result) setTransactions(result.transactions);
      })
      .catch(() => {
        if (active) setError("Could not load demo funding activity. Try again.");
      });
    return () => { active = false; };
  }, [router]);

  async function adjust(event: FormEvent<HTMLFormElement>, accountId: string) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setMessage("");
    const form = new FormData(formElement);
    try {
      const response = await fetch(`/api/admin/accounts/${encodeURIComponent(accountId)}/adjustments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: form.get("direction"),
          amount: form.get("amount"),
          reason: form.get("reason"),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        notification?: { status: string; error: string | null };
      };
      if (!response.ok) throw new Error(result.error ?? "Could not adjust demo balance.");
      setMessage(
        result.notification?.status === "SENT"
          ? "Demo adjustment saved, audited, and emailed to the user."
          : "Demo adjustment saved and audited; the email needs attention.",
      );
      if (result.notification?.status === "FAILED") {
        setError(
          result.notification.error ?? "The notification email was not sent.",
        );
      }
      formElement.reset();
      await load().catch(() => {
        setError(
          "Adjustment completed, but the activity list could not refresh.",
        );
      });
    } catch (adjustmentError) {
      setError(
        adjustmentError instanceof Error
          ? adjustmentError.message
          : "Could not adjust demo balance.",
      );
    }
  }

  async function retryNotification(notificationId: string) {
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
        throw new Error(result.error ?? "Could not resend the notification.");
      }
      setMessage("Adjustment notification sent.");
      await load();
    } catch (retryError) {
      setError(
        retryError instanceof Error
          ? retryError.message
          : "Could not resend the notification.",
      );
    }
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div><p className={styles.eyebrow}>Test environment</p><h1>Demo funding</h1><p>Balances and adjustments are restricted to synthetic demo accounts.</p></div>
        <span className={styles.readOnlyNotice}>No real payment rails</span>
      </div>
      {error && <p className={styles.formError} role="alert">{error} <button type="button" onClick={() => void load()}>Retry</button></p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Recent ledger activity</h2><p>Latest 100 demo transactions, with masked account numbers.</p></div></div>
        {transactions.length === 0 ? <p className={styles.emptyState}>No demo ledger activity.</p> : (
          <div className={styles.fundingList}>
            {transactions.map((transaction) => {
              const notification = transaction.notification;
              return (
                <article className={styles.fundingCard} key={transaction.id}>
                <div className={styles.fundingHeading}>
                  <div><strong>{transaction.type.replaceAll("_", " ").toLowerCase()}</strong><span>{transaction.reason}</span></div>
                  <time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time>
                </div>
                {notification && (
                  <p className={styles.fundingActor} role="status">
                    User email: {notification.status.toLowerCase()}
                    {notification.status === "FAILED" && (
                      <>
                        {" · "}
                        {notification.failureMessage ?? "Delivery failed."}
                        {" "}
                        <button
                          className={styles.textButton}
                          onClick={() => void retryNotification(notification.id)}
                          type="button"
                        >
                          Retry email
                        </button>
                      </>
                    )}
                  </p>
                )}
                <p className={styles.fundingActor}>
                  {transaction.adminActorEmail ? `Admin: ${transaction.adminActorEmail}` : `User: ${transaction.initiatedByEmail ?? "unknown"}`}
                </p>
                {transaction.entries.map((entry) => (
                  <div className={styles.fundingEntry} key={`${transaction.id}-${entry.accountId}`}>
                    <span>{entry.userName} · {entry.currency} · ending {entry.accountNumberLastFour} · {entry.direction.toLowerCase()} {entry.amount} · balance {entry.balance}</span>
                    <form className={styles.adjustmentForm} onSubmit={(event) => void adjust(event, entry.accountId)}>
                      <select aria-label="Adjustment type" name="direction"><option value="CREDIT">Credit</option><option value="DEBIT">Debit</option></select>
                      <input aria-label="Amount" max="10000" min="0.01" name="amount" placeholder="Amount" required step="0.01" type="number" />
                      <input aria-label="Reason" maxLength={500} minLength={8} name="reason" placeholder="Reason" required />
                      <button className={styles.primaryButton} type="submit">Adjust</button>
                    </form>
                  </div>
                ))}
              </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
