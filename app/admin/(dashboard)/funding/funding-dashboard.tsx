"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

type Branch = {
  id: string;
  name: string;
  currency: string;
  balance: string;
};

type EligibleAccount = {
  id: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  userName: string;
  userEmail: string | null;
};

type FundingTransaction = {
  id: string;
  type: string;
  reason: string;
  createdAt: string;
  adminActorEmail: string | null;
  entries: Array<{
    direction: string;
    amount: string;
    account: {
      accountNumberLastFour: string;
      currency: string;
      userName: string;
    } | null;
    branch: { name: string; currency: string } | null;
  }>;
};

type FundingData = {
  branches: Branch[];
  accounts: EligibleAccount[];
  transactions: FundingTransaction[];
};

export default function FundingDashboard() {
  const router = useRouter();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [accounts, setAccounts] = useState<EligibleAccount[]>([]);
  const [transactions, setTransactions] = useState<FundingTransaction[]>([]);
  const [search, setSearch] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [accountType, setAccountType] = useState("");
  const [branchId, setBranchId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [direction, setDirection] = useState("CREDIT");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async (accountSearch = search) => {
    const response = await fetch(
      `/api/admin/funding?q=${encodeURIComponent(accountSearch)}`,
      { cache: "no-store" },
    );
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }

    const result = await readJsonResponse<FundingData & { error?: string }>(
      response,
    );
    if (!response.ok) {
      throw new Error(result.error ?? "Could not load funding activity.");
    }

    setBranches(result.branches);
    setAccounts(result.accounts);
    setTransactions(result.transactions);
    setSearchedQuery(accountSearch.trim());
    setBranchId((current) =>
      result.branches.some((branch) => branch.id === current)
        ? current
        : (result.branches[0]?.id ?? ""),
    );
    setAccountId((current) =>
      result.accounts.some((account) => account.id === current) ? current : "",
    );
    setError("");
  }, [router, search]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/funding", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        const result = await readJsonResponse<FundingData & { error?: string }>(
          response,
        );
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load funding activity.");
        }
        return result;
      })
      .then((result) => {
        if (active && result) {
          setBranches(result.branches);
          setAccounts(result.accounts);
          setTransactions(result.transactions);
          setSearchedQuery("");
          setBranchId(result.branches[0]?.id ?? "");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load funding activity.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  const selectedBranch = branches.find((branch) => branch.id === branchId);
  const matchingAccounts = useMemo(
    () =>
      selectedBranch
        ? accounts.filter(
            (account) =>
              account.currency === selectedBranch.currency &&
              (!accountType ||
                account.accountType.toLowerCase() === accountType),
          )
        : [],
    [accountType, accounts, selectedBranch],
  );

  async function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await load(search);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not search verified accounts.",
      );
    }
  }

  async function createBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/admin/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          currency: form.get("currency"),
          openingBalance: form.get("openingBalance"),
          reason: form.get("reason"),
        }),
      });
      const result = await readJsonResponse<{
        branch?: Branch;
        error?: string;
      }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not create the branch cash account.");
      }

      formElement.reset();
      await load();
      if (result.branch) setBranchId(result.branch.id);
      setMessage("Branch cash account created and opening balance recorded.");
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Could not create the branch cash account.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCounterTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selectedAccount = matchingAccounts.find(
      (account) => account.id === form.get("accountId"),
    );
    const selectedBranch = branches.find(
      (branch) => branch.id === form.get("branchCashAccountId"),
    );
    const amount = form.get("amount");
    const action = form.get("direction") === "CREDIT" ? "Deposit" : "Withdrawal";

    if (!selectedAccount || !selectedBranch || typeof amount !== "string") {
      setError("Select an eligible account and branch before continuing.");
      return;
    }

    if (
      !window.confirm(
        `Confirm ${action.toLowerCase()} of ${amount} ${selectedAccount.currency} for ${selectedAccount.userName} (account ending ${selectedAccount.accountNumberLastFour}) at ${selectedBranch.name}?`,
      )
    ) {
      return;
    }

    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/funding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: form.get("accountId"),
          branchCashAccountId: form.get("branchCashAccountId"),
          direction: form.get("direction"),
          amount: form.get("amount"),
          description: form.get("description"),
        }),
      });
      const result = await readJsonResponse<{
        type?: string;
        currency?: string;
        accountNumberLastFour?: string;
        branchName?: string;
        error?: string;
      }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not record the funding transaction.");
      }

      setMessage(
        `${result.type === "COUNTER_DEPOSIT" ? "Deposit" : "Withdrawal"} recorded for account ending ${result.accountNumberLastFour} at ${result.branchName}.`,
      );
      formElement.reset();
      setAccountId("");
      await load();
    } catch (transactionError) {
      setError(
        transactionError instanceof Error
          ? transactionError.message
          : "Could not record the funding transaction.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Branch operations</p>
          <h1>Funding</h1>
          <p>Credit or debit active, verified accounts against branch cash.</p>
        </div>
        <span className={styles.readOnlyNotice}>
          Customer and branch balances update together
        </span>
      </div>

      {error && <p className={styles.formError} role="alert">{error}</p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2>Branch cash accounts</h2>
            <p>Each branch keeps a separate balance in its own currency.</p>
          </div>
        </div>
        {branches.length === 0 ? (
          <p className={styles.emptyState}>No branches have been set up yet.</p>
        ) : (
          <div className={styles.branchAccountList}>
            {branches.map((branch) => (
              <article className={styles.branchAccountCard} key={branch.id}>
                <strong>{branch.name}</strong>
                <span>{branch.currency} {branch.balance}</span>
              </article>
            ))}
          </div>
        )}
        <form className={styles.branchSetupForm} onSubmit={(event) => void createBranch(event)}>
          <h3>Create a branch cash account</h3>
          <label>
            <span>Branch name</span>
            <input maxLength={100} minLength={2} name="name" required />
          </label>
          <label>
            <span>Currency</span>
            <input
              autoCapitalize="characters"
              maxLength={3}
              minLength={3}
              name="currency"
              placeholder="USD"
              required
            />
          </label>
          <label>
            <span>Opening cash balance</span>
            <input
              defaultValue="0.00"
              min="0"
              name="openingBalance"
              required
              step="0.01"
              type="number"
            />
          </label>
          <label className={styles.counterReasonField}>
            <span>Opening balance reason</span>
            <input maxLength={350} minLength={8} name="reason" required />
          </label>
          <button className={styles.primaryButton} disabled={submitting} type="submit">
            Create branch
          </button>
        </form>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2>Record branch funding</h2>
            <p>
              Deposits credit the customer and increase branch cash; withdrawals debit the
              customer and reduce branch cash.
            </p>
          </div>
        </div>
        {branches.length > 0 && (
          <div className={styles.counterSelectionFilters}>
            <label>
              <span>Branch</span>
              <select
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setAccountId("");
                }}
                value={branchId}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} · {branch.currency} {branch.balance}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Account type</span>
              <select
                onChange={(event) => {
                  setAccountType(event.target.value);
                  setAccountId("");
                }}
                value={accountType}
              >
                <option value="">All account types</option>
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="current">Current</option>
              </select>
            </label>
          </div>
        )}
        <form className={styles.counterSearchForm} onSubmit={(event) => void searchAccounts(event)}>
          <label>
            <span>Find a verified customer account</span>
            <input
              maxLength={100}
              minLength={2}
              onChange={(event) => {
                setSearch(event.target.value);
                setAccounts([]);
                setAccountId("");
                setSearchedQuery("");
              }}
              placeholder="Name, email, or account number"
              value={search}
            />
          </label>
          <button className={styles.secondaryButton} type="submit">Search</button>
        </form>
        {branches.length === 0 ? (
          <p className={styles.emptyState}>Create a branch cash account before recording funding.</p>
        ) : search.trim().length < 2 ? (
          <p className={styles.emptyState}>Search by customer name, email, or account number to begin.</p>
        ) : searchedQuery !== search.trim() ? (
          <p className={styles.emptyState}>Submit the search to load eligible customer accounts.</p>
        ) : matchingAccounts.length === 0 ? (
          <p className={styles.emptyState}>No eligible accounts were found in this branch currency.</p>
        ) : (
          <form
            className={styles.counterForm}
            onSubmit={(event) => void submitCounterTransaction(event)}
          >
            <input name="branchCashAccountId" type="hidden" value={branchId} />
            <label>
              <span>Customer account</span>
              <select
                name="accountId"
                onChange={(event) => setAccountId(event.target.value)}
                required
                value={accountId}
              >
                <option value="">Select an account</option>
                {matchingAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.userName} · {account.userEmail ?? "email unavailable"} · {account.accountType.toLowerCase()} ending {account.accountNumberLastFour} · balance {account.balance}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Action</span>
              <select
                name="direction"
                onChange={(event) => setDirection(event.target.value)}
                value={direction}
              >
                <option value="CREDIT">Deposit / credit</option>
                <option value="DEBIT">Withdrawal / debit</option>
              </select>
            </label>
            <label>
              <span>Amount</span>
              <input
                max="99999999999999999.99"
                min="0.01"
                name="amount"
                required
                step="0.01"
                type="number"
              />
            </label>
            <label className={styles.counterReasonField}>
              <span>Transaction description</span>
              <input maxLength={500} minLength={8} name="description" required />
            </label>
            <button className={styles.primaryButton} disabled={submitting || !accountId} type="submit">
              {direction === "CREDIT" ? "Record deposit" : "Record withdrawal"}
            </button>
          </form>
        )}
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2>Recent funding activity</h2>
              <p>Latest 100 audited branch deposits and withdrawals.</p>
          </div>
        </div>
        {transactions.length === 0 ? (
          <p className={styles.emptyState}>No funding activity yet.</p>
        ) : (
          <div className={styles.counterActivityList}>
            {transactions.map((transaction) => (
              <article className={styles.counterActivityCard} key={transaction.id}>
                <div className={styles.fundingHeading}>
                  <div>
                    <strong>{transaction.type.replaceAll("_", " ").toLowerCase()}</strong>
                    <span>{transaction.reason}</span>
                  </div>
                  <time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time>
                </div>
                <p className={styles.fundingActor}>
                  Admin: {transaction.adminActorEmail ?? "unknown"}
                </p>
                {transaction.entries.map((entry, index) => (
                  <p className={styles.fundingActor} key={`${transaction.id}-${index}`}>
                    {entry.account
                      ? `${entry.account.userName} · account ending ${entry.account.accountNumberLastFour}`
                      : entry.branch?.name ?? "Branch"}{" "}
                    · {entry.direction.toLowerCase()} {entry.amount} {entry.account?.currency ?? entry.branch?.currency}
                  </p>
                ))}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const body = await response.text();
  if (!body) {
    throw new Error(
      response.ok
        ? "The funding service returned an empty response."
        : `The funding service returned an empty error response (${response.status}).`,
    );
  }

  try {
    return JSON.parse(body) as T;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        response.ok
          ? "The funding service returned an invalid response."
          : `The funding service returned an invalid error response (${response.status}).`,
      );
    }
    throw error;
  }
}
