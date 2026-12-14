"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "../dashboard.module.css";

type Account = {
  id: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  status: string;
  verificationStatus: string;
  transferAccess: boolean;
  transferSuspended: boolean;
  isDemo: boolean;
  createdAt: string;
};

const currencies = ["USD", "EUR", "GBP", "CAD"];
const accountTypes = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current" },
];

export default function AccountsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountType, setAccountType] = useState("checking");
  const [currency, setCurrency] = useState("USD");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account/accounts", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }

        const result = (await response.json()) as {
          error?: string;
          accounts?: Account[];
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load your accounts.");
        }
        return result.accounts ?? [];
      })
      .then((result) => {
        if (active && result) {
          setAccounts(result);
          setError("");
          setLoading(false);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load your accounts.",
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function openAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountType, currency }),
      });
      const result = (await response.json()) as {
        error?: string;
        account?: Account;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not open your account.");
      }

      const newAccount = result.account;
      if (!newAccount) {
        throw new Error("The new account was not returned. Refresh and retry.");
      }

      setAccounts((current) => [...current, newAccount]);
      setMessage(
        `${accountType[0].toUpperCase()}${accountType.slice(1)} account opened. It has a zero balance and is pending verification.`,
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not open your account.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Your banking</p>
          <h1>Accounts</h1>
          <p>View every account linked to your profile and open another deposit account.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section aria-busy={loading} className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Linked accounts</h2>
        </div>
        {loading ? (
          <p className={styles.emptyState}>Loading your accounts…</p>
        ) : accounts.length === 0 ? (
          <p className={styles.emptyState}>No accounts are linked to your profile.</p>
        ) : (
          <div className={styles.dataList}>
            {accounts.map((account) => (
              <article className={styles.accountManagementRow} key={account.id}>
                <div>
                  <strong>{account.accountType.toLowerCase()} account</strong>
                  <small>•••• {account.accountNumberLastFour} · {account.currency}</small>
                  <small>
                    Verification: {account.verificationStatus.toLowerCase()}
                  </small>
                </div>
                <strong>
                  {formatMoney(Number(account.balance), account.currency)}
                </strong>
                <div className={styles.accountManagementStatus}>
                  <span className={styles.badge}>{account.status.toLowerCase()}</span>
                  <small>
                    {account.transferSuspended
                      ? "Transfers suspended"
                      : account.transferAccess
                        ? "Transfer access enabled"
                        : "Transfer access disabled"}
                  </small>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Open a deposit account</h2>
        </div>
        <p className={styles.accountOpeningNotice}>
          Additional accounts open with a zero balance and pending verification.
          Transfer access remains disabled until reviewed. Real-money transfers
          are not available in this app.
        </p>
        <form className={styles.accountOpeningForm} onSubmit={(event) => void openAccount(event)}>
          <label className={styles.field}>
            <span>Account type</span>
            <select
              onChange={(event) => setAccountType(event.target.value)}
              value={accountType}
            >
              {accountTypes.map((type) => (
                <option key={type.value} value={type.value}>{type.label}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Currency</span>
            <select
              onChange={(event) => setCurrency(event.target.value)}
              value={currency}
            >
              {currencies.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <button className={styles.buttonPrimary} disabled={busy} type="submit">
            {busy ? "Opening..." : "Open account"}
          </button>
        </form>
        <p className={styles.accountOpeningNotice}>
          Looking for a credit card?{" "}
          <Link className={styles.textLink} href="/dashboard/cards">
            View card applications
          </Link>
          . Credit cards are requested separately and are not transfer accounts.
        </p>
      </section>
    </main>
  );
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
