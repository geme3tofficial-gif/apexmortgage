"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyAmount, supportedCurrencies } from "@/lib/currencies";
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

type FxWallet = {
  id: string;
  currency: string;
  balance: string;
  createdAt: string;
};

const accountTypes = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current" },
];

export default function AccountsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [fxWallets, setFxWallets] = useState<FxWallet[]>([]);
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
          fxWallets?: FxWallet[];
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load your accounts.");
        }
        return {
          accounts: result.accounts ?? [],
          fxWallets: result.fxWallets ?? [],
        };
      })
      .then((result) => {
        if (active && result) {
          setAccounts(result.accounts);
          setFxWallets(result.fxWallets ?? []);
          setAccountType((current) => {
            const availableTypes = getAvailableAccountTypes(result.accounts);
            return availableTypes.some((type) => type.value === current)
              ? current
              : availableTypes[0]?.value ?? "";
          });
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

      const updatedAccounts = [...accounts, newAccount];
      setAccounts(updatedAccounts);
      setAccountType(
        getAvailableAccountTypes(updatedAccounts)[0]?.value ?? "",
      );
      setMessage(
        `${accountType[0].toUpperCase()}${accountType.slice(1)} account opened. It has a zero balance and is pending verification.`,
      );
      window.dispatchEvent(new Event("dashboard:refresh"));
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

  const availableAccountTypes = getAvailableAccountTypes(accounts);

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
                  <Link className={styles.accountActionLink} href="/dashboard/cards">
                    Apply for a card
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-label="FX wallets" className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Currency wallets</h2>
        </div>
        <p className={styles.accountOpeningNotice}>
          Converted balances are kept separately from deposit accounts and can be
          converted into an eligible account or another currency wallet.
        </p>
        {fxWallets.length === 0 ? (
          <p className={styles.emptyState}>No currency wallets yet. They are created when you convert funds.</p>
        ) : (
          <div className={styles.dataList}>
            {fxWallets.map((wallet) => (
              <article className={styles.accountManagementRow} key={wallet.id}>
                <div>
                  <strong>{wallet.currency} currency wallet</strong>
                  <small>FX wallet · conversion only</small>
                </div>
                <strong>{formatMoney(Number(wallet.balance), wallet.currency)}</strong>
                <div className={styles.accountManagementStatus}>
                  <span className={styles.badge}>wallet</span>
                  <Link className={styles.accountActionLink} href="/dashboard#currency-exchange">
                    Convert currency
                  </Link>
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
          You may have one open account of each type. A new account starts with a
          zero balance and pending verification; transfer access stays disabled
          until an administrator approves it.
        </p>
        {availableAccountTypes.length > 0 ? (
          <form
            className={styles.accountOpeningForm}
            onSubmit={(event) => void openAccount(event)}
          >
            <label className={styles.field}>
              <span>Account type</span>
              <select
                disabled={loading}
                onChange={(event) => setAccountType(event.target.value)}
                required
                value={accountType}
              >
                {availableAccountTypes.map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span>Currency</span>
              <select
                disabled={loading}
                onChange={(event) => setCurrency(event.target.value)}
                value={currency}
              >
                {supportedCurrencies.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            <button
              className={styles.buttonPrimary}
              disabled={busy || loading}
              type="submit"
            >
              {busy ? "Opening..." : "Open account"}
            </button>
          </form>
        ) : (
          <p className={styles.emptyState}>
            You already have an open account of every type. You may open another
            after the existing account of that type is closed.
          </p>
        )}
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

function getAvailableAccountTypes(accounts: Account[]) {
  return accountTypes.filter(
    (type) =>
      !accounts.some(
        (account) =>
          account.accountType.toLowerCase() === type.value &&
          account.status !== "CLOSED",
      ),
  );
}

function formatMoney(value: number, currency: string) {
  return formatCurrencyAmount(value, currency);
}
