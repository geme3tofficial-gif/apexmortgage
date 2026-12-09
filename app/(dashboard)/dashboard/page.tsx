"use client";

import Link from "next/link";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import styles from "./dashboard.module.css";

type DashboardData = {
  user: { loginId: string; firstName: string; lastName: string };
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
  spendingByMonth: Array<{ month: string; currency: string; amount: string }>;
};

export default function CustomerDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const [currentTime, setCurrentTime] = useState<number | null>(null);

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
    const refresh = () => {
      loadDashboard().catch(() => {
        if (active) setError("Could not load your account dashboard. Try again.");
      });
    };

    refresh();
    window.addEventListener("dashboard:refresh", refresh);
    return () => {
      active = false;
      window.removeEventListener("dashboard:refresh", refresh);
    };
  }, [loadDashboard]);

  useEffect(() => {
    startTransition(() => {
      setCurrentTime(Date.now());
    });
  }, []);

  const currencies = useMemo(
    () => Array.from(new Set(data?.accounts.map((account) => account.currency) ?? [])),
    [data?.accounts],
  );
  const chartCurrency = currencies.includes(selectedCurrency)
    ? selectedCurrency
    : currencies[0] ?? "USD";
  const monthlySpending = useMemo(() => {
    if (currentTime === null) return [];

    const months = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(currentTime);
      month.setUTCDate(1);
      month.setUTCHours(0, 0, 0, 0);
      month.setUTCMonth(month.getUTCMonth() - 5 + index);
      const row = data?.spendingByMonth.find((item) => {
        const itemDate = new Date(item.month);
        return (
          item.currency === chartCurrency &&
          itemDate.getUTCFullYear() === month.getUTCFullYear() &&
          itemDate.getUTCMonth() === month.getUTCMonth()
        );
      });
      return {
        month,
        amount: Number(row?.amount ?? 0),
        label: new Intl.DateTimeFormat("en-US", { month: "short" }).format(month),
      };
    });
    return months;
  }, [chartCurrency, currentTime, data?.spendingByMonth]);
  const maxSpending = Math.max(...monthlySpending.map((item) => item.amount), 1);
  const currentSpending = monthlySpending[monthlySpending.length - 1]?.amount ?? 0;
  const balancesByCurrency = new Map<string, number>();
  data?.accounts.forEach((account) => {
    balancesByCurrency.set(
      account.currency,
      (balancesByCurrency.get(account.currency) ?? 0) + Number(account.balance),
    );
  });

  if (!data) {
    return (
      <main className={styles.page}>
        <p className={error ? styles.alert : styles.emptyState} role={error ? "alert" : undefined}>
          {error || "Loading your dashboard..."}
        </p>
        {error && (
          <button
            className={styles.buttonPrimary}
            onClick={() => void loadDashboard()}
            type="button"
          >
            Retry
          </button>
        )}
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <section className={styles.welcome}>
        <p className={styles.eyebrow}>Your account overview</p>
        <h1>Good day, {data.user.firstName}</h1>
        <p>Here is a clear view of your accounts, recent activity, and spending.</p>
        <p className={styles.userIdNote}>
          Your User ID: <strong>{data.user.loginId}</strong>
          <span>Use this number the next time you sign in.</span>
        </p>
      </section>

      {data.security.locked && (
        <p className={styles.alert} role="alert">
          Access is locked for security review. Contact support.{" "}
          {data.security.lockReason ?? ""}
        </p>
      )}
      {!data.demoActionsEnabled && (
        <p className={styles.notice}>
          Simulated funding and transfers are unavailable for this account.
        </p>
      )}
      {error && <p className={styles.alert} role="alert">{error}</p>}

      <section aria-label="Account summary" className={styles.summaryGrid}>
        {Array.from(balancesByCurrency.entries()).map(([currency, balance]) => (
          <article className={styles.summaryCard} key={currency}>
            <span className={styles.summaryLabel}>Total balance · {currency}</span>
            <strong className={styles.summaryValue}>{formatMoney(balance, currency)}</strong>
          </article>
        ))}
        <article className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Linked accounts</span>
          <strong className={styles.summaryValue}>{data.accounts.length}</strong>
        </article>
        <article className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Spending this month</span>
          <strong className={styles.summaryValue}>
            {formatMoney(currentSpending, chartCurrency)}
          </strong>
        </article>
      </section>

      <section aria-labelledby="spending-title" className={styles.chartPanel}>
        <div className={styles.chartHeader}>
          <div>
            <p className={styles.eyebrow}>Cash flow</p>
            <h2 id="spending-title">Monthly spending</h2>
          </div>
          {currencies.length > 1 && (
            <label className={styles.chartCurrency}>
              <span className={styles.srOnly}>Currency</span>
              <select
                onChange={(event) => setSelectedCurrency(event.target.value)}
                value={chartCurrency}
              >
                {currencies.map((currency) => (
                  <option key={currency} value={currency}>{currency}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div
          aria-label={`Monthly spending in ${chartCurrency} for the last six months`}
          className={styles.chart}
          role="img"
        >
          {monthlySpending.map((item) => (
            <div
              aria-label={`${item.label}: ${formatMoney(item.amount, chartCurrency)}`}
              className={styles.chartGroup}
              key={`${item.month.getUTCFullYear()}-${item.month.getUTCMonth()}`}
              title={`${item.label}: ${formatMoney(item.amount, chartCurrency)}`}
            >
              <div className={styles.chartBarTrack}>
                <span
                  className={styles.chartBar}
                  style={{
                    height: `${item.amount === 0 ? 0 : Math.max(4, item.amount / maxSpending * 100)}%`,
                  }}
                />
              </div>
              <span className={styles.chartLabel}>{item.label}</span>
            </div>
          ))}
        </div>
        <p className={styles.chartCaption}>
          Spending is calculated from debit entries in your ledger and shown separately by account currency.
        </p>
      </section>

      <section aria-labelledby="accounts-title" className={styles.accountSection}>
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>Your accounts</p>
            <h2 id="accounts-title">Accounts</h2>
          </div>
        </div>
        <div className={styles.accountGrid}>
          {data.accounts.length === 0 ? (
            <article className={styles.card}>
              <p className={styles.emptyState}>No accounts are linked to your profile.</p>
            </article>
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
              <p className={styles.balance}>
                {formatMoney(Number(account.balance), account.currency)}
              </p>
              <p className={styles.verification}>
                Verification: {account.verificationStatus.toLowerCase()}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="activity-title" className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <div>
            <p className={styles.eyebrow}>Ledger</p>
            <h2 id="activity-title">Recent activity</h2>
          </div>
          <Link className={styles.textLink} href="/dashboard/transactions">
            See all
          </Link>
        </div>
        {data.transactions.length === 0 ? (
          <p className={styles.emptyState}>No recent transactions.</p>
        ) : (
          <div className={styles.dataList}>
            {data.transactions.slice(0, 6).map((transaction) => (
              <article className={styles.dataRow} key={transaction.id}>
                <div>
                  <strong>{transaction.type.replaceAll("_", " ").toLowerCase()}</strong>
                  <small>{transaction.reason}</small>
                </div>
                <div>
                  {transaction.entries.map((entry, index) => (
                    <small key={`${transaction.id}-${index}`}>
                      {entry.direction.toLowerCase()} · {entry.currency}{" "}
                      {Number(entry.amount).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} ···· {entry.accountNumberLastFour}
                    </small>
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

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
