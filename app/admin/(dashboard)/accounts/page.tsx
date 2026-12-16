"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyAmount } from "@/lib/currencies";
import ManagementModal from "../management-modal";
import styles from "../../admin.module.css";

type AccountSummary = {
  id: string;
  userId: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  status: string;
  verificationStatus: string;
  transferAccess: boolean;
  transferSuspended: boolean;
  isDemo: boolean;
  updatedAt: string;
  user: { firstName: string; lastName: string };
};

type AccountsResponse = {
  accounts: AccountSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export default function AdminAccountsPage() {
  const router = useRouter();
  const [result, setResult] = useState<AccountsResponse | null>(null);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedAccount, setSelectedAccount] = useState<{
    accountId: string;
    userId: string;
  } | null>(null);

  const requestAccounts = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page) });
    if (activeQuery) params.set("q", activeQuery);
    const response = await fetch(`/api/admin/accounts?${params}`, {
      cache: "no-store",
    });
    if (response.status === 401) {
      router.replace("/admin/login");
      return null;
    }

    const data = (await response.json()) as AccountsResponse & { error?: string };
    if (!response.ok) {
      throw new Error(data.error ?? "Could not load accounts.");
    }
    return data;
  }, [activeQuery, page, router]);

  useEffect(() => {
    let active = true;
    requestAccounts()
      .then((data) => {
        if (active && data) {
          setResult(data);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load accounts.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestAccounts]);

  async function refreshAccounts() {
    const data = await requestAccounts();
    if (data) {
      setResult(data);
      setError("");
    }
  }

  async function retryAccounts() {
    setLoading(true);
    try {
      await refreshAccounts();
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load accounts.",
      );
    } finally {
      setLoading(false);
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextQuery = query.trim();
    if (page === 1 && activeQuery === nextQuery) {
      void retryAccounts();
      return;
    }
    setLoading(true);
    setPage(1);
    setActiveQuery(nextQuery);
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Administration</p>
          <h1>Accounts</h1>
          <p>Review verification, account status, and wallet transfer access.</p>
        </div>
        <span className={styles.readOnlyNotice}>
          Account actions require a reason and are audited
        </span>
      </div>

      <section className={styles.panel}>
        <form className={styles.searchForm} onSubmit={submitSearch}>
          <label className={styles.loginField}>
            <span>Search accounts</span>
            <input
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Account number, owner name, or login ID"
              value={query}
            />
          </label>
          <button className={styles.primaryButton} type="submit">
            Search
          </button>
          <span className={styles.resultCount}>
            {result ? `${result.total} accounts` : "Loading accounts..."}
          </span>
        </form>

        {error && (
          <p className={styles.formError} role="alert">
            {error}{" "}
            <button type="button" onClick={() => void retryAccounts()}>
              Retry
            </button>
          </p>
        )}

        {loading && !result ? (
          <p className={styles.emptyState}>Loading accounts...</p>
        ) : result && result.accounts.length === 0 ? (
          <p className={styles.emptyState}>No accounts match that search.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Owner</th>
                  <th>Account</th>
                  <th>Balance</th>
                  <th>Status</th>
                  <th>Verification</th>
                  <th>Transfers</th>
                  <th>Mode</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {result?.accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.user.firstName} {account.user.lastName}</strong>
                    </td>
                    <td>
                      {account.accountType.toLowerCase()} · {account.currency}
                      <span>•••• {account.accountNumberLastFour}</span>
                    </td>
                    <td>{formatMoney(account.balance, account.currency)}</td>
                    <td><StatusBadge value={account.status} /></td>
                    <td><StatusBadge value={account.verificationStatus} /></td>
                    <td>
                      {account.transferSuspended
                        ? "Suspended"
                        : account.transferAccess
                          ? "Enabled"
                          : "Disabled"}
                    </td>
                    <td>{account.isDemo ? "Demo" : "Live"}</td>
                    <td>
                      <button
                        className={styles.textButton}
                        onClick={() =>
                          setSelectedAccount({
                            accountId: account.id,
                            userId: account.userId,
                          })
                        }
                        type="button"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result && result.totalPages > 1 && (
          <div className={styles.pagination}>
            <button
              className={styles.secondaryButton}
              disabled={page <= 1 || loading}
              onClick={() => {
                setLoading(true);
                setPage((current) => current - 1);
              }}
              type="button"
            >
              Previous
            </button>
            <span>Page {page} of {result.totalPages}</span>
            <button
              className={styles.secondaryButton}
              disabled={page >= result.totalPages || loading}
              onClick={() => {
                setLoading(true);
                setPage((current) => current + 1);
              }}
              type="button"
            >
              Next
            </button>
          </div>
        )}
      </section>

      {selectedAccount && (
        <ManagementModal
          focusAccountId={selectedAccount.accountId}
          onClose={() => setSelectedAccount(null)}
          onUpdated={refreshAccounts}
          userId={selectedAccount.userId}
        />
      )}
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`${styles.statusBadge} ${styles[`status${value}`] ?? ""}`}>
      {value.toLowerCase()}
    </span>
  );
}

function formatMoney(value: string, currency: string) {
  return formatCurrencyAmount(value, currency);
}
