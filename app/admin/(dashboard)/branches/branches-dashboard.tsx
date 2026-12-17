"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyAmount } from "@/lib/currencies";
import styles from "../../admin.module.css";

type Branch = {
  id: string;
  name: string;
  currency: string;
  balance: string;
  isActive: boolean;
  hasLedgerActivity: boolean;
  createdAt: string;
};

type CustomerAccount = {
  id: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  userName: string;
  userEmail: string | null;
};

type BranchTransaction = {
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
  branches: Array<{
    id: string;
    name: string;
    currency: string;
    balance: string;
  }>;
  accounts: CustomerAccount[];
  transactions: BranchTransaction[];
};

export default function BranchesDashboard() {
  const router = useRouter();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [branchDetailsOpen, setBranchDetailsOpen] = useState(false);
  const [fundingData, setFundingData] = useState<FundingData | null>(null);
  const [accountSearch, setAccountSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [accountId, setAccountId] = useState("");
  const [direction, setDirection] = useState("CREDIT");
  const [editingBranchId, setEditingBranchId] = useState("");
  const [editName, setEditName] = useState("");
  const [editCurrency, setEditCurrency] = useState("");
  const [createBranchError, setCreateBranchError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const createBranchDialogRef = useRef<HTMLDialogElement>(null);
  const createBranchFormRef = useRef<HTMLFormElement>(null);
  const branchDetailsDialogRef = useRef<HTMLDialogElement>(null);

  const selectedBranch = branches.find(
    (branch) => branch.id === selectedBranchId,
  );
  const eligibleAccounts = useMemo(
    () =>
      selectedBranch
        ? (fundingData?.accounts ?? []).filter(
            (account) => account.currency === selectedBranch.currency,
          )
        : [],
    [fundingData, selectedBranch],
  );
  const selectedAccount = eligibleAccounts.find(
    (account) => account.id === accountId,
  );
  const editingBranch = branches.find(
    (branch) => branch.id === editingBranchId,
  );

  const loadBranches = useCallback(
    async (preferredBranchId?: string): Promise<Branch[] | null> => {
      const response = await fetch("/api/admin/branches", { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/admin/login");
        return null;
      }
      const result = await readJsonResponse<{
        branches?: Branch[];
        error?: string;
      }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not load branches.");
      }
      if (!Array.isArray(result.branches)) {
        throw new Error("The branch service returned an invalid response.");
      }

      const nextBranches = result.branches;
      setBranches(nextBranches);
      setSelectedBranchId((current) => {
        const preferred = nextBranches.find(
          (branch) => branch.id === preferredBranchId && branch.isActive,
        );
        if (preferred) return preferred.id;
        const currentBranch = nextBranches.find(
          (branch) => branch.id === current && branch.isActive,
        );
        return currentBranch?.id ?? nextBranches.find((branch) => branch.isActive)?.id ?? "";
      });
      return nextBranches;
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    fetch("/api/admin/branches", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        const result = await readJsonResponse<{
          branches?: Branch[];
          error?: string;
        }>(response);
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load branches.");
        }
        if (!Array.isArray(result.branches)) {
          throw new Error("The branch service returned an invalid response.");
        }
        return result.branches;
      })
      .then((result) => {
        if (active && result) {
          setBranches(result);
          setSelectedBranchId(
            result.find((branch) => branch.isActive)?.id ?? "",
          );
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load branches.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [loadBranches, router]);

  useEffect(() => {
    if (!selectedBranch) {
      return;
    }

    let active = true;
    const params = new URLSearchParams({
      branchId: selectedBranch.id,
      q: submittedSearch,
    });
    fetch(`/api/admin/funding?${params.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        const result = await readJsonResponse<FundingData & { error?: string }>(
          response,
        );
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load branch funding.");
        }
        return result;
      })
      .then((result) => {
        if (active && result) {
          setFundingData(result);
          setError("");
          setAccountId((current) =>
            result.accounts.some(
              (account) =>
                account.id === current &&
                account.currency === selectedBranch.currency,
            )
              ? current
              : "",
          );
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load branch funding.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [router, selectedBranch, submittedSearch, refreshKey]);

  useEffect(() => {
    const dialog = branchDetailsDialogRef.current;
    if (branchDetailsOpen && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [branchDetailsOpen]);

  async function createBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setCreateBranchError("");
    setError("");
    setMessage("");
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
        branch?: { id: string };
        error?: string;
      }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not create the branch.");
      }
      if (!result.branch?.id) {
        throw new Error("The branch was created, but its details could not be loaded.");
      }

      formElement.reset();
      setMessage("Branch created and opening cash balance recorded.");
      createBranchDialogRef.current?.close();
      try {
        await loadBranches(result.branch.id);
      } catch (refreshError: unknown) {
        setError(
          refreshError instanceof Error
            ? `Branch created, but the list could not be refreshed: ${refreshError.message}`
            : "Branch created, but the list could not be refreshed.",
        );
      }
    } catch (createError) {
      setCreateBranchError(
        createError instanceof Error
          ? createError.message
          : "Could not create the branch.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/branches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingBranchId,
          name: form.get("name"),
          currency: form.get("currency"),
          reason: form.get("reason"),
        }),
      });
      const result = await readJsonResponse<{ error?: string }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update the branch.");
      }

      setEditingBranchId("");
      setMessage("Branch details updated and audited.");
      try {
        await loadBranches();
      } catch (refreshError: unknown) {
        setError(
          refreshError instanceof Error
            ? `Branch updated, but the list could not be refreshed: ${refreshError.message}`
            : "Branch updated, but the list could not be refreshed.",
        );
      }
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update the branch.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function setBranchActive(branch: Branch) {
    if (
      branch.isActive &&
      !window.confirm(
        `Archive ${branch.name}? The branch must have a zero cash balance and no pending staff requests. Its ledger history will be retained.`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = branch.isActive
        ? await fetch(`/api/admin/branches?id=${encodeURIComponent(branch.id)}`, {
            method: "DELETE",
          })
        : await fetch("/api/admin/branches", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: branch.id, isActive: true }),
          });
      const result = await readJsonResponse<{ error?: string }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update branch status.");
      }

      setMessage(branch.isActive ? "Branch archived." : "Branch reactivated.");
      if (branch.id === selectedBranchId) {
        setAccountId("");
        setSubmittedSearch("");
        setAccountSearch("");
      }
      try {
        await loadBranches();
      } catch (refreshError: unknown) {
        setError(
          refreshError instanceof Error
            ? `Branch status changed, but the list could not be refreshed: ${refreshError.message}`
            : "Branch status changed, but the list could not be refreshed.",
        );
      }
    } catch (statusError) {
      setError(
        statusError instanceof Error
          ? statusError.message
          : "Could not update branch status.",
      );
    } finally {
      setBusy(false);
    }
  }

  function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setAccountId("");
    setSubmittedSearch(accountSearch.trim());
  }

  async function submitCounterTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBranch || !selectedAccount) {
      setError("Select an eligible account and active branch before continuing.");
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = String(form.get("amount") ?? "");
    const action = direction === "CREDIT" ? "deposit" : "withdrawal";
    if (
      !window.confirm(
        `Confirm ${action} of ${amount} ${selectedBranch.currency} ${direction === "CREDIT" ? "from" : "to"} ${selectedBranch.name} ${direction === "CREDIT" ? "for" : "from"} ${selectedAccount.userName} (account ending ${selectedAccount.accountNumberLastFour})?`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/funding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: selectedAccount.id,
          branchCashAccountId: selectedBranch.id,
          direction,
          amount,
          description: form.get("description"),
        }),
      });
      const result = await readJsonResponse<{
        type?: string;
        accountBalance?: string;
        branchBalance?: string;
        accountNumberLastFour?: string;
        branchName?: string;
        customerNotificationId?: string;
        notification?: { status: string; error: string | null };
        error?: string;
      }>(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Could not record the branch transaction.");
      }

      setMessage(
        `${result.type === "COUNTER_DEPOSIT" ? "Deposit" : "Withdrawal"} recorded for account ending ${result.accountNumberLastFour} at ${result.branchName}; in-app customer notification created${
          result.notification?.status === "SENT" ? " and email sent." : "."
        }`,
      );
      if (result.notification && result.notification.status !== "SENT") {
        setError(
          result.notification?.error ??
            "The transaction and in-app notification were recorded, but the optional email was not confirmed.",
        );
      }
      formElement.reset();
      setAccountId("");
      setBranches((current) =>
        current.map((branch) =>
          branch.id === selectedBranch.id && result.branchBalance
            ? { ...branch, balance: result.branchBalance }
            : branch,
        ),
      );
      setFundingData((current) =>
        current
          ? {
              ...current,
              accounts: current.accounts.map((account) =>
                account.id === selectedAccount.id && result.accountBalance
                  ? { ...account, balance: result.accountBalance }
                  : account,
              ),
            }
          : current,
      );
      setRefreshKey((current) => current + 1);
    } catch (transactionError) {
      setError(
        transactionError instanceof Error
          ? transactionError.message
          : "Could not record the branch transaction.",
      );
    } finally {
      setBusy(false);
    }
  }

  function beginEdit(branch: Branch) {
    setEditingBranchId(branch.id);
    setEditName(branch.name);
    setEditCurrency(branch.currency);
    setError("");
    setMessage("");
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Administration</p>
          <h1>Branches</h1>
          <p>Manage branch cash accounts and process customer transactions from branch funds.</p>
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
            <h2>All branches</h2>
            <p>Archived branches retain their ledger history and can be reactivated.</p>
          </div>
          <button
            className={styles.primaryButton}
            disabled={busy}
            onClick={() => {
              setCreateBranchError("");
              const dialog = createBranchDialogRef.current;
              if (dialog && !dialog.open) dialog.showModal();
            }}
            type="button"
          >
            Add branch
          </button>
        </div>
        {branches.length === 0 ? (
          <p className={styles.emptyState}>No branches have been created yet.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>Currency</th>
                  <th>Cash balance</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((branch) => (
                  <tr key={branch.id}>
                    <td>
                      <strong>{branch.name}</strong>
                      <span>Created {formatDate(branch.createdAt)}</span>
                    </td>
                    <td>{branch.currency}</td>
                    <td>{formatMoney(branch.balance, branch.currency)}</td>
                    <td>{branch.isActive ? "Active" : "Archived"}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          className={styles.secondaryButton}
                          disabled={busy}
                          onClick={() => {
                            setSelectedBranchId(branch.id);
                            setBranchDetailsOpen(true);
                            setEditingBranchId("");
                            setAccountSearch("");
                            setSubmittedSearch("");
                            setAccountId("");
                            if (branch.id !== selectedBranchId) {
                              setFundingData(null);
                            }
                            setError("");
                            setMessage("");
                          }}
                          type="button"
                        >
                          {branch.isActive ? "Select branch" : "View branch"}
                        </button>
                        <button
                          className={
                            branch.isActive ? styles.dangerButton : styles.primaryButton
                          }
                          disabled={busy}
                          onClick={() => void setBranchActive(branch)}
                          type="button"
                        >
                          {branch.isActive ? "Archive" : "Reactivate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </section>

      <dialog
        aria-labelledby="branch-create-title"
        className={styles.branchCreateDialog}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) {
            createBranchDialogRef.current?.close();
          }
        }}
        onClose={() => {
          createBranchFormRef.current?.reset();
          setCreateBranchError("");
        }}
        ref={createBranchDialogRef}
      >
        <header className={styles.managementHeader}>
          <div>
            <h2 id="branch-create-title">Create a branch cash account</h2>
          </div>
          <button
            aria-label="Close dialog"
            className={styles.modalClose}
            disabled={busy}
            onClick={() => createBranchDialogRef.current?.close()}
            type="button"
          >
            ×
          </button>
        </header>
        <form
          className={styles.branchSetupForm}
          onSubmit={(event) => void createBranch(event)}
          ref={createBranchFormRef}
        >
          {createBranchError && (
            <p className={styles.formError} role="alert">
              {createBranchError}
            </p>
          )}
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
              step="any"
              type="number"
            />
          </label>
          <label>
            <span>Opening balance reason</span>
            <input maxLength={350} minLength={8} name="reason" required />
          </label>
          <div className={styles.branchCreateActions}>
            <button
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => createBranchDialogRef.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className={styles.primaryButton} disabled={busy} type="submit">
              {busy ? "Saving..." : "Create branch"}
            </button>
          </div>
        </form>
      </dialog>

      {selectedBranch && branchDetailsOpen && (
        <dialog
          aria-labelledby="branch-details-title"
          className={styles.branchDetailsDialog}
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget && !busy) {
              branchDetailsDialogRef.current?.close();
            }
          }}
          onClose={() => {
            setBranchDetailsOpen(false);
            setEditingBranchId("");
          }}
          ref={branchDetailsDialogRef}
        >
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <h2 id="branch-details-title">
                {selectedBranch.name} · {selectedBranch.currency}
              </h2>
              <p>
                Deposits credit the customer and reduce branch cash. Withdrawals debit the
                customer and return cash to the branch.
              </p>
            </div>
            <div className={styles.branchDetailsActions}>
              {!selectedBranch.isActive && (
                <span className={styles.readOnlyNotice}>Archived</span>
              )}
              <span className={styles.readOnlyNotice}>
                Cash available: {formatMoney(selectedBranch.balance, selectedBranch.currency)}
              </span>
              <button
                className={styles.secondaryButton}
                disabled={busy}
                onClick={() => router.push("/admin/money-movements")}
                type="button"
              >
                Review ACH / wire / SWIFT
              </button>
              {editingBranch?.id !== selectedBranch.id && (
                <button
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => beginEdit(selectedBranch)}
                  type="button"
                >
                  Edit branch
                </button>
              )}
              <button
                aria-label="Close branch details"
                className={styles.modalClose}
                disabled={busy}
                onClick={() => branchDetailsDialogRef.current?.close()}
                type="button"
              >
                ×
              </button>
            </div>
          </div>

          {error && <p className={styles.formError} role="alert">{error}</p>}
          {message && <p className={styles.successMessage} role="status">{message}</p>}

          {editingBranch?.id === selectedBranch.id && (
            <form
              className={styles.branchSetupForm}
              onSubmit={(event) => void updateBranch(event)}
            >
              <h3>Update {editingBranch.name}</h3>
              <label>
                <span>Branch name</span>
                <input
                  maxLength={100}
                  minLength={2}
                  name="name"
                  onChange={(event) => setEditName(event.target.value)}
                  required
                  value={editName}
                />
              </label>
              <label>
                <span>Currency</span>
                <input
                  autoCapitalize="characters"
                  disabled={
                    editingBranch.hasLedgerActivity ||
                    Number(editingBranch.balance) !== 0
                  }
                  maxLength={3}
                  minLength={3}
                  name="currency"
                  onChange={(event) => setEditCurrency(event.target.value.toUpperCase())}
                  required
                  value={editCurrency}
                />
              </label>
              <label className={styles.counterReasonField}>
                <span>Update reason</span>
                <input maxLength={350} minLength={8} name="reason" required />
              </label>
              <div className={styles.rowActions}>
                <button className={styles.primaryButton} disabled={busy} type="submit">
                  Save changes
                </button>
                <button
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => setEditingBranchId("")}
                  type="button"
                >
                  Cancel
                </button>
              </div>
              {(editingBranch.hasLedgerActivity ||
                Number(editingBranch.balance) !== 0) && (
                <p className={styles.counterReasonField}>
                  Currency cannot be changed while this branch has cash or ledger history.
                </p>
              )}
            </form>
          )}

          {selectedBranch.isActive ? (
            <>
              <form
                className={styles.counterSearchForm}
                onSubmit={(event) => void searchAccounts(event)}
              >
                <label>
                  <span>Find an active, verified customer account</span>
                  <input
                    maxLength={100}
                    minLength={2}
                    onChange={(event) => {
                      setAccountSearch(event.target.value);
                      setSubmittedSearch("");
                      setAccountId("");
                    }}
                    placeholder="Name, email, or account number"
                    value={accountSearch}
                  />
                </label>
                <button className={styles.secondaryButton} type="submit">Search</button>
              </form>

              {submittedSearch.length < 2 ? (
                <p className={styles.emptyState}>Search to list eligible customer accounts.</p>
              ) : eligibleAccounts.length === 0 ? (
                <p className={styles.emptyState}>
                  No active, verified accounts were found in {selectedBranch.currency}.
                </p>
              ) : (
                <form
                  className={styles.counterForm}
                  onSubmit={(event) => void submitCounterTransaction(event)}
                >
                  <label>
                    <span>Customer account</span>
                    <select
                      name="accountId"
                      onChange={(event) => setAccountId(event.target.value)}
                      required
                      value={accountId}
                    >
                      <option value="">Select an account</option>
                      {eligibleAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.userName} · {account.userEmail ?? "email unavailable"} · {account.accountType.toLowerCase()} ending {account.accountNumberLastFour} · {account.currency} {account.balance}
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
                      <option value="CREDIT">Deposit to customer (cash leaves branch)</option>
                      <option value="DEBIT">Withdraw from customer (cash returns to branch)</option>
                    </select>
                  </label>
                  <label>
                    <span>Amount ({selectedBranch.currency})</span>
                    <input
                      max="99999999999999999.99"
                      min={selectedBranch.currency === "JPY" ? "1" : "0.01"}
                      name="amount"
                      required
                      step={selectedBranch.currency === "JPY" ? "1" : "0.01"}
                      type="number"
                    />
                  </label>
                  <label className={styles.counterReasonField}>
                    <span>Transaction description</span>
                    <input maxLength={500} minLength={8} name="description" required />
                  </label>
                  <button
                    className={styles.primaryButton}
                    disabled={busy || !accountId}
                    type="submit"
                  >
                    {busy
                      ? "Recording..."
                      : direction === "CREDIT"
                        ? "Record branch-funded deposit"
                        : "Record branch withdrawal"}
                  </button>
                </form>
              )}
            </>
          ) : (
            <p className={styles.emptyState}>
              Reactivate this branch from the listings to resume customer transactions.
            </p>
          )}

          <div className={styles.panelHeading}>
            <div>
              <h3>Branch transaction history</h3>
              <p>Latest 100 audited transactions for this branch.</p>
            </div>
          </div>
          {!fundingData || fundingData.transactions.length === 0 ? (
            <p className={styles.emptyState}>No transactions recorded for this branch.</p>
          ) : (
            <div className={styles.counterActivityList}>
              {fundingData.transactions.map((transaction) => (
                <article className={styles.counterActivityCard} key={transaction.id}>
                  <div className={styles.fundingHeading}>
                    <div>
                      <strong>{transaction.type.replaceAll("_", " ").toLowerCase()}</strong>
                      <span>{transaction.reason}</span>
                    </div>
                    <time dateTime={transaction.createdAt}>
                      {formatDate(transaction.createdAt)}
                    </time>
                  </div>
                  <p className={styles.fundingActor}>
                    Admin: {transaction.adminActorEmail ?? "unknown"}
                  </p>
                  {transaction.entries.map((entry, index) => (
                    <p className={styles.fundingActor} key={`${transaction.id}-${index}`}>
                      {entry.account
                        ? `${entry.account.userName} · account ending ${entry.account.accountNumberLastFour}`
                        : entry.branch?.name ?? selectedBranch.name}{" "}
                      · {entry.direction.toLowerCase()} {entry.amount}{" "}
                      {entry.account?.currency ?? entry.branch?.currency ?? selectedBranch.currency}
                    </p>
                  ))}
                </article>
              ))}
            </div>
          )}
        </section>
        </dialog>
      )}
    </div>
  );
}

function formatMoney(value: string, currency: string) {
  return formatCurrencyAmount(value, currency);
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
        ? "The branch service returned an empty response."
        : `The branch service returned an empty error response (${response.status}).`,
    );
  }

  try {
    return JSON.parse(body) as T;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        response.ok
          ? "The branch service returned an invalid response."
          : `The branch service returned an invalid error response (${response.status}).`,
      );
    }
    throw error;
  }
}
