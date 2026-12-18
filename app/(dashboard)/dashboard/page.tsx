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
import {
  formatCurrencyAmount,
  isSupportedCurrency,
  supportedCurrencies,
} from "@/lib/currencies";
import {
  customerBaseCurrencyChangedEvent,
  customerBaseCurrencyStorageKey,
  customerDefaultAccountChangedEvent,
  customerDefaultAccountStorageKey,
} from "@/lib/customer-account-preference";
import DashboardIcon from "./dashboard-icon";
import { DashboardOverviewSkeleton } from "./dashboard-skeleton";
import FxExchangePanel, { type ReferenceRates } from "./fx-exchange-panel";
import styles from "./dashboard.module.css";

type DashboardData = {
  user: { loginId: string; firstName: string; lastName: string };
  security: { locked: boolean; lockReason: string | null };
  transferRequestsEnabled: boolean;
  accounts: Array<{
    id: string;
    accountNumber: string;
    accountNumberLastFour: string;
    accountType: string;
    currency: string;
    balance: string;
    spendingLimit: string | null;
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
    externalTransfer: {
      status: string;
      rail: string;
      externalReference: string | null;
      recipient: {
        accountHolderName: string;
        bankName: string | null;
        accountNumberLastFour: string;
      };
    } | null;
    status: "SUCCESSFUL" | "FAILED" | "IN_PROGRESS";
    entries: Array<{
      direction: string;
      amount: string;
      currency: string;
      accountNumberLastFour: string;
      accountLabel: string;
      accountHolderName: string | null;
      branchName: string | null;
    }>;
    parties: Array<{
      role: "SENDER" | "RECEIVER";
      name: string;
      details: string;
    }>;
  }>;
  spendingByMonth: Array<{ month: string; currency: string; amount: string }>;
};

export default function CustomerDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [totalCurrency, setTotalCurrency] =
    useState<(typeof supportedCurrencies)[number] | "">("");
  const [error, setError] = useState("");
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const [referenceRates, setReferenceRates] = useState<ReferenceRates | null>(null);
  const handleReferenceRatesLoaded = useCallback((rates: ReferenceRates) => {
    setReferenceRates(rates);
  }, []);

  const loadDashboard = useCallback(async () => {
    const response = await fetch("/api/account/dashboard", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as
        | { code?: string; error?: string; detail?: string }
        | null;
      if (result?.code === "PROFILE_NOT_FOUND") {
        router.replace("/login?confirmation=profile_missing");
        return;
      }
      throw new Error(
        (result?.detail ? `${result.error ?? "Could not load your account dashboard."} ${result.detail}` : result?.error) ??
          `Could not load your account dashboard (HTTP ${response.status}).`,
      );
    }
    const result = (await response.json()) as DashboardData;
    setData(result);
    const storedAccountId = window.localStorage.getItem(
      customerDefaultAccountStorageKey(result.user.loginId),
    );
    setSelectedAccountId(
      result.accounts.some((account) => account.id === storedAccountId)
        ? storedAccountId ?? ""
        : "",
    );
    const storedCurrency = window.localStorage.getItem(
      customerBaseCurrencyStorageKey(result.user.loginId),
    );
    const preferredCurrency = storedCurrency ?? "";
    setTotalCurrency(
      isSupportedCurrency(preferredCurrency) ? preferredCurrency : "",
    );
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
    const updateTotalCurrency = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const currency = (event.detail as { currency?: unknown } | null)?.currency;
      if (typeof currency === "string" && isSupportedCurrency(currency)) {
        setTotalCurrency(currency);
      }
    };
    window.addEventListener(customerBaseCurrencyChangedEvent, updateTotalCurrency);
    return () =>
      window.removeEventListener(customerBaseCurrencyChangedEvent, updateTotalCurrency);
  }, []);

  useEffect(() => {
    startTransition(() => {
      setCurrentTime(Date.now());
    });
  }, []);

  const currencies = useMemo(
    () => Array.from(new Set(data?.accounts.map((account) => account.currency) ?? [])),
    [data?.accounts],
  );
  const quotedCurrencies = currencies.filter((currency) => currency !== "USD");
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
    data?.accounts.find((account) => account.id === selectedAccountId) ??
    data?.accounts.find((account) => account.status === "ACTIVE") ??
    data?.accounts[0] ??
    null;
  const assetCurrency = isSupportedCurrency(totalCurrency)
    ? totalCurrency
    : primaryAccount?.currency ?? "USD";
  const totalAccountBalance = useMemo(() => {
    if (!primaryAccount || !data) return null;
    return data.accounts.reduce<number | null>((total, account) => {
      if (total === null) return null;
      const amount = Number(account.balance);
      if (!Number.isFinite(amount)) return null;
      if (account.currency === assetCurrency) return total + amount;
      const sourceRate = Number(referenceRates?.usdRates[account.currency]);
      const targetRate = Number(referenceRates?.usdRates[assetCurrency]);
      if (!(sourceRate > 0) || !(targetRate > 0)) return null;
      return total + (amount / sourceRate) * targetRate;
    }, 0);
  }, [data, primaryAccount, assetCurrency, referenceRates]);
  const spendingLimit = Number(primaryAccount?.spendingLimit ?? 0);
  const derivedUsage =
    spendingLimit > 0 ? (Number(primaryAccount?.spent ?? 0) / spendingLimit) * 100 : 0;
  const spendingUsage = Number(primaryAccount?.percentUsage ?? derivedUsage);
  const spendingUsageWidth = Math.min(100, Math.max(0, spendingUsage));

  function chooseDefaultAccount(accountId: string) {
    setSelectedAccountId(accountId);
    if (!data) return;
    window.localStorage.setItem(
      customerDefaultAccountStorageKey(data.user.loginId),
      accountId,
    );
    window.dispatchEvent(
      new CustomEvent(customerDefaultAccountChangedEvent, { detail: { accountId } }),
    );
  }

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
          <h1>Hello, {data.user.firstName}</h1>
        </div>
        <div className={styles.overviewWelcomeAside}>
          <p className={styles.overviewLoginId}>
            User ID <strong>{data.user.loginId}</strong>
          </p>
          {quotedCurrencies.length > 0 && (
            <div
              aria-label="Account currency reference rates"
              className={styles.currencyRateList}
              role="region"
            >
              {quotedCurrencies.map((currency) => {
                const usdPerCurrency =
                  Number(referenceRates?.usdRates[currency]) > 0
                    ? 1 / Number(referenceRates?.usdRates[currency])
                    : null;
                return (
                  <div className={styles.currencyRateItem} key={currency}>
                    <span className={styles.currencyRatePair}>
                      <span className={styles.currencyRateBase}>{currency}</span>
                      <span aria-hidden="true">/</span>
                      <span className={styles.currencyRateQuote}>USD</span>
                    </span>
                    <strong>
                      {usdPerCurrency === null
                        ? referenceRates
                          ? "Rate unavailable"
                          : "Loading rate…"
                        : `1 ${currency} = ${formatRate(usdPerCurrency)} USD`}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {data.security.locked && (
        <p className={styles.alert} role="alert">
          Access is locked for security review. Contact support.{" "}
          {data.security.lockReason ?? ""}
        </p>
      )}
      {data.accounts.length > 0 && !data.transferRequestsEnabled && (
        <p className={styles.notice}>
          Internal wallet transfers are unavailable for this account.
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
                <label className={styles.overviewCardAccountSelect}>
                  <span className={styles.srOnly}>Choose the account shown on your dashboard</span>
                  <select
                    aria-label="Default account shown on dashboard"
                    onChange={(event) => chooseDefaultAccount(event.target.value)}
                    value={primaryAccount.id}
                  >
                    {data.accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.accountType.replaceAll("_", " ").toUpperCase()}
                        {" · "}{account.currency}
                      </option>
                    ))}
                  </select>
                </label>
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
                {primaryAccount.accountNumber}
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
              <strong>
                {totalAccountBalance === null
                  ? "Rates unavailable"
                  : (
                    <CountUpBalance
                      key={`${assetCurrency}-${totalAccountBalance}`}
                      currency={assetCurrency}
                      value={totalAccountBalance}
                    />
                  )}
              </strong>
              <small>
                All accounts converted to {assetCurrency} at reference rates
              </small>
            </article>
            <article className={`${styles.overviewMetric} ${styles.cashCardMetric}`}>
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
          <Link className={styles.overviewAction} href="/dashboard/recipients">
            <span className={styles.overviewActionIcon}><DashboardIcon name="recipients" /></span>
            <strong>Recipients</strong>
          </Link>
          <Link className={styles.overviewAction} href="/dashboard/support">
            <span className={styles.overviewActionIcon}><DashboardIcon name="support" /></span>
            <strong>Support</strong>
          </Link>
          <Link className={styles.overviewAction} href="/dashboard/recipients">
            <span className={`${styles.overviewActionIcon} ${styles.overviewAddIcon}`}>
              <DashboardIcon name="add" />
            </span>
            <strong>Add recipient</strong>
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
                  <Link className={styles.accountActionLink} href="/dashboard/cards">
                    Apply for a card
                  </Link>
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
                  <th scope="col">Sender</th>
                  <th scope="col">Receiver</th>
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
                        <strong>{transactionDescription(transaction)}</strong>
                        <small>{transactionTypeLabel(transaction.type)}</small>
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
                      {(["SENDER", "RECEIVER"] as const).map((role) => {
                        const parties = transaction.parties.filter((party) => party.role === role);
                        return (
                          <td key={role}>
                            {parties.length === 0
                              ? "—"
                              : parties.map((party, index) => (
                                  <small key={`${transaction.id}-${role}-${index}`}>
                                    {party.name} · {party.details}
                                  </small>
                                ))}
                          </td>
                        );
                      })}
                      <td>{transaction.id.slice(0, 8).toUpperCase()}</td>
                      <td>
                        <span
                          className={`${styles.recordedPill} ${
                            transaction.status === "FAILED"
                              ? styles.transactionStatusFailed
                              : transaction.status === "IN_PROGRESS"
                                ? styles.transactionStatusInProgress
                                : ""
                          }`}
                        >
                          {transaction.status === "IN_PROGRESS"
                            ? "In-progress"
                            : transaction.status === "FAILED"
                              ? "Failed"
                              : "Successful"}
                        </span>
                      </td>
                      <td><time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FxExchangePanel onReferenceRatesLoaded={handleReferenceRatesLoaded} />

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

    </main>
  );
}

function openDashboardModal(kind: "transfer" | "support") {
  window.dispatchEvent(new CustomEvent("dashboard:open-modal", { detail: kind }));
}

function formatMoney(value: number, currency: string) {
  return formatCurrencyAmount(value, currency);
}

function transactionTypeLabel(type: string) {
  if (type === "ADMIN_ADJUSTMENT") return "Bank transfer";
  if (type === "COUNTER_DEPOSIT") return "Bank deposit";
  if (type === "COUNTER_WITHDRAWAL") return "Bank withdrawal";
  if (type === "INTERNAL_TRANSFER") return "Bank transfer";
  if (type === "EXTERNAL_TRANSFER_PENDING") return "Bank transfer";
  return type.replaceAll("_", " ").toLowerCase();
}

function transactionDescription(transaction: { type: string; reason: string }) {
  if (
    transaction.type === "ADMIN_ADJUSTMENT" ||
    transaction.type === "COUNTER_DEPOSIT" ||
    transaction.type === "COUNTER_WITHDRAWAL"
  ) {
    return transactionTypeLabel(transaction.type);
  }
  return transaction.reason || transactionTypeLabel(transaction.type);
}

function CountUpBalance({
  currency,
  value,
}: {
  currency: string;
  value: number;
}) {
  const [displayedValue, setDisplayedValue] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayedValue(value);
      return;
    }

    let frame = 0;
    const duration = 900;
    const startedAt = performance.now();

    setDisplayedValue(0);
    const animate = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      setDisplayedValue(value * easedProgress);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [currency, value]);

  return (
    <span aria-label={formatMoney(value, currency)}>
      {formatMoney(displayedValue, currency)}
    </span>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatRate(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumSignificantDigits: 8,
  }).format(value);
}
