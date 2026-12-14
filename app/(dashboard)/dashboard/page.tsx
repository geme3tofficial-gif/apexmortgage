"use client";

import Link from "next/link";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import DashboardIcon from "./dashboard-icon";
import { DashboardOverviewSkeleton } from "./dashboard-skeleton";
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
    spendingLimit: string | null;
    rewardPoints: string;
    homeLoanBalance: string;
    cashCardBalance: string;
    autoLoanBalance: string;
    spent: string;
    percentUsage: string | null;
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
    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as
        | { code?: string; error?: string }
        | null;
      if (result?.code === "PROFILE_NOT_FOUND") {
        router.replace("/login?confirmation=profile_missing");
        return;
      }
      throw new Error(
        result?.error ??
          `Could not load your account dashboard (HTTP ${response.status}).`,
      );
    }
    setData((await response.json()) as DashboardData);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadDashboard().catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load your account dashboard. Try again.",
          );
        }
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
  const primaryAccount =
    data?.accounts.find((account) => account.status === "ACTIVE") ??
    data?.accounts[0] ??
    null;
  const rewardPoints =
    data?.accounts.reduce((total, account) => total + Number(account.rewardPoints), 0) ?? 0;
  const spendingLimit = Number(primaryAccount?.spendingLimit ?? 0);
  const derivedUsage =
    spendingLimit > 0 ? (Number(primaryAccount?.spent ?? 0) / spendingLimit) * 100 : 0;
  const spendingUsage = Number(primaryAccount?.percentUsage ?? derivedUsage);
  const spendingUsageWidth = Math.min(100, Math.max(0, spendingUsage));

  if (!data) {
    return (
      <main aria-busy={!error} className={styles.page}>
        {error ? (
          <>
            <p className={styles.alert} role="alert">{error}</p>
          <button
            className={styles.buttonPrimary}
              onClick={() => {
                loadDashboard().catch((loadError: unknown) => {
                  setError(
                    loadError instanceof Error
                      ? loadError.message
                      : "Could not load your account dashboard. Try again.",
                  );
                });
              }}
            type="button"
          >
            Retry
          </button>
          </>
        ) : (
          <DashboardOverviewSkeleton />
        )}
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <section className={styles.overviewWelcome}>
        <div>
          <p className={styles.eyebrow}>My account</p>
          <h1>{getGreeting(currentTime)}, {data.user.firstName}</h1>
          <p>
            Surecrest Bank Rewards{" "}
            <strong>{rewardPoints.toLocaleString("en-US", { maximumFractionDigits: 2 })} points</strong>
          </p>
        </div>
        <p className={styles.overviewLoginId}>
          User ID <strong>{data.user.loginId}</strong>
        </p>
      </section>

      {data.security.locked && (
        <p className={styles.alert} role="alert">
          Access is locked for security review. Contact support.{" "}
          {data.security.lockReason ?? ""}
        </p>
      )}
      {data.accounts.length > 0 && !data.demoActionsEnabled && (
        <p className={styles.notice}>
          Simulated funding and transfers are unavailable for this account.
        </p>
      )}
      {error && <p className={styles.alert} role="alert">{error}</p>}

      {primaryAccount ? (
        <>
          <section aria-label="Primary account" className={styles.overviewAccountCard}>
            <div className={styles.overviewAccountDetails}>
              <div className={styles.overviewAccountHeader}>
                <div>
                  <p className={styles.overviewAccountLabel}>
                    {primaryAccount.accountType.replaceAll("_", " ")}
                  </p>
                  <span className={styles.overviewAccountNumber}>
                    •••• {primaryAccount.accountNumberLastFour}
                  </span>
                </div>
                <span className={styles.badge}>{primaryAccount.status.toLowerCase()}</span>
              </div>
              <p className={styles.overviewBalanceLabel}>Available balance</p>
              <p className={styles.overviewBalance}>
                {formatMoney(Number(primaryAccount.balance), primaryAccount.currency)}
              </p>
              {spendingLimit > 0 && (
                <div className={styles.spendingLimit}>
                  <div className={styles.spendingLimitText}>
                    <span>Spending limit</span>
                    <strong>{formatMoney(spendingLimit, primaryAccount.currency)}</strong>
                  </div>
                  <div
                    aria-label={`${spendingUsage.toFixed(1)}% of spending limit used`}
                    className={styles.spendingTrack}
                    role="img"
                  >
                    <span style={{ width: `${spendingUsageWidth}%` }} />
                  </div>
                  <span className={styles.spendingUsage}>{spendingUsage.toFixed(1)}% used</span>
                </div>
              )}
              <p className={styles.verification}>
                Verification: {primaryAccount.verificationStatus.toLowerCase()}
              </p>
            </div>
            <div
              aria-label="Primary account card"
              className={styles.overviewBankCard}
              role="group"
            >
              <div className={styles.overviewBankCardTop}>
                <Image
                  alt=""
                  className={styles.overviewCardEmblem}
                  height={30}
                  src="/images/surecrest-emblem.png"
                  width={54}
                />
                <span
                  aria-hidden="true"
                  className={`${styles.overviewCardChip} ${styles.overviewCardChipDesktop}`}
                />
              </div>
              <div className={styles.overviewCardAccountMeta}>
                <span className={styles.overviewCardAccountType}>
                  {primaryAccount.accountType.replaceAll("_", " ")}
                </span>
                <div className={styles.overviewCardStatusGroup}>
                  <span className={styles.overviewCardStatus}>
                    {primaryAccount.status.toLowerCase()}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`${styles.overviewCardChip} ${styles.overviewCardChipMobile}`}
                  />
                </div>
              </div>
              <span className={styles.overviewCardNumber}>
                •••• &nbsp; •••• &nbsp; •••• &nbsp; {primaryAccount.accountNumberLastFour}
              </span>
              <div className={styles.overviewCardBalance}>
                <span>Available balance</span>
                <strong>
                  {formatMoney(Number(primaryAccount.balance), primaryAccount.currency)}
                </strong>
              </div>
            </div>
          </section>

          <section aria-label="Account balances" className={styles.overviewMetrics}>
            <article className={styles.overviewMetric}>
              <span>Account balance</span>
              <strong>{formatMoney(Number(primaryAccount.balance), primaryAccount.currency)}</strong>
              <small>Current account balance</small>
            </article>
            <article className={styles.overviewMetric}>
              <span>Cash card balance</span>
              <strong>{formatMoney(Number(primaryAccount.cashCardBalance), primaryAccount.currency)}</strong>
              <small>Outstanding balance</small>
            </article>
            <article className={styles.overviewMetric}>
              <span>Auto loan</span>
              <strong>{formatMoney(Number(primaryAccount.autoLoanBalance), primaryAccount.currency)}</strong>
              <small>Outstanding principal balance</small>
            </article>
            <article className={styles.overviewMetric}>
              <span>Spent</span>
              <strong>{formatMoney(Number(primaryAccount.spent), primaryAccount.currency)}</strong>
              <small>Account spending</small>
            </article>
          </section>
        </>
      ) : (
        <section className={styles.listPanel}>
          <p className={styles.emptyState}>No accounts are linked to your profile.</p>
        </section>
      )}

      <section aria-labelledby="quick-actions-title" className={styles.overviewPanel}>
        <div className={styles.overviewPanelHeader}>
          <div>
            <p className={styles.eyebrow}>Move money</p>
            <h2 id="quick-actions-title">Pay &amp; transfer</h2>
          </div>
        </div>
        <div className={styles.overviewActionGrid}>
          <button
            className={styles.overviewAction}
            onClick={() => openDashboardModal("transfer")}
            type="button"
          >
            <span className={styles.overviewActionIcon}><DashboardIcon name="send" /></span>
            <strong>Send money</strong>
          </button>
          <button
            className={styles.overviewAction}
            onClick={() => openDashboardModal("funding")}
            type="button"
          >
            <span className={styles.overviewActionIcon}><DashboardIcon name="add" /></span>
            <strong>Add money</strong>
          </button>
          <Link className={styles.overviewAction} href="/dashboard/recipients">
            <span className={styles.overviewActionIcon}><DashboardIcon name="recipients" /></span>
            <strong>Recipients</strong>
          </Link>
          <Link className={styles.overviewAction} href="/dashboard/support">
            <span className={styles.overviewActionIcon}><DashboardIcon name="support" /></span>
            <strong>Support</strong>
          </Link>
        </div>
      </section>

      <section aria-labelledby="other-accounts-title" className={styles.overviewPanel}>
          <div className={styles.overviewPanelHeader}>
            <div>
              <p className={styles.eyebrow}>Your accounts</p>
              <h2 id="other-accounts-title">All linked accounts</h2>
            </div>
            <Link className={styles.textLink} href="/dashboard/accounts">
              Manage accounts
            </Link>
          </div>
          {data.accounts.length === 0 ? (
            <p className={styles.emptyState}>No accounts are linked to your profile.</p>
          ) : (
            <div className={styles.overviewAccountList}>
              {data.accounts.map((account) => (
                <article className={styles.overviewAccountRow} key={account.id}>
                  <div>
                    <strong>{account.accountType.replaceAll("_", " ")} account</strong>
                    <small>•••• {account.accountNumberLastFour}</small>
                    <small>
                      {account.currency} · verification {account.verificationStatus.toLowerCase()}
                    </small>
                  </div>
                  <strong>{formatMoney(Number(account.balance), account.currency)}</strong>
                  <span className={styles.badge}>{account.status.toLowerCase()}</span>
                </article>
              ))}
            </div>
          )}
        </section>

      <section aria-labelledby="activity-title" className={styles.overviewPanel}>
        <div className={styles.overviewPanelHeader}>
          <div>
            <p className={styles.eyebrow}>Ledger</p>
            <h2 id="activity-title">Recent transactions</h2>
          </div>
          <Link className={styles.textLink} href="/dashboard/transactions">See all</Link>
        </div>
        {data.transactions.length === 0 ? (
          <p className={styles.emptyState}>No recent transactions.</p>
        ) : (
          <div className={styles.overviewTableWrap}>
            <table className={styles.overviewTable}>
              <thead>
                <tr>
                  <th scope="col">Description</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Account</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Status</th>
                  <th scope="col">Date &amp; time</th>
                </tr>
              </thead>
              <tbody>
                {data.transactions.slice(0, 6).map((transaction) => {
                  return (
                    <tr key={transaction.id}>
                      <td>
                        <strong>{transaction.reason || transaction.type.replaceAll("_", " ").toLowerCase()}</strong>
                        <small>{transaction.type.replaceAll("_", " ").toLowerCase()}</small>
                      </td>
                      <td>
                        {transaction.entries.length === 0
                          ? "—"
                          : transaction.entries.map((entry, index) => (
                              <small
                                className={entry.direction === "CREDIT" ? styles.creditAmount : undefined}
                                key={`${transaction.id}-amount-${index}`}
                              >
                                {entry.direction === "DEBIT" ? "−" : "+"}
                                {formatMoney(Number(entry.amount), entry.currency)}
                              </small>
                            ))}
                      </td>
                      <td>
                        {transaction.entries.length === 0
                          ? "—"
                          : transaction.entries.map((entry, index) => (
                              <small key={`${transaction.id}-account-${index}`}>
                                •••• {entry.accountNumberLastFour}
                              </small>
                            ))}
                      </td>
                      <td>{transaction.id.slice(0, 8).toUpperCase()}</td>
                      <td><span className={styles.recordedPill}>Recorded</span></td>
                      <td><time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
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
          Current month total: {formatMoney(currentSpending, chartCurrency)}.
        </p>
      </section>

      <p className={styles.disclaimer}>
        Demo funding and transfers only simulate ledger activity in the development environment. No real money is moved.
      </p>
    </main>
  );
}

function getGreeting(timestamp: number | null) {
  if (timestamp === null) return "Good day";
  const hour = new Date(timestamp).getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function openDashboardModal(kind: "funding" | "transfer" | "support") {
  window.dispatchEvent(new CustomEvent("dashboard:open-modal", { detail: kind }));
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
