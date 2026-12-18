"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { currencyMinorUnits } from "@/lib/currencies";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type Transaction = {
  id: string;
  type: string;
  reason: string;
  createdAt: string;
  branchName: string | null;
  status: "SUCCESSFUL" | "FAILED" | "IN_PROGRESS";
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
  parties: Array<{
    role: "SENDER" | "RECEIVER";
    name: string;
    details: string;
  }>;
  entries: Array<{
    direction: "CREDIT" | "DEBIT";
    amount: string;
    currency: string;
    accountNumberLastFour: string;
    accountLabel: string;
  }>;
};

export default function TransactionsPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (direction) params.set("direction", direction);

      fetch(`/api/account/transactions?${params.toString()}`, { cache: "no-store" })
        .then(async (response) => {
          if (response.status === 401) {
            router.replace("/login");
            return null;
          }
          const result = (await response.json()) as {
            error?: string;
            transactions?: Transaction[];
          };
          if (!response.ok) throw new Error(result.error ?? "Could not load transactions.");
          return result.transactions ?? [];
        })
        .then((result) => {
          if (active && result) {
            setTransactions(result);
            setError("");
            setLoading(false);
          }
        })
        .catch((loadError: unknown) => {
          if (!active) return;
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load transactions. Try again.",
          );
          setLoading(false);
        });
    }, search ? 180 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [direction, router, search]);

  function exportTransactions() {
    const rows = [
      ["Date", "Type", "Description", "Branch", "Status", "Sender", "Receiver", "Payment reference", "Direction", "Amount", "Currency", "Account or wallet"],
      ...transactions.flatMap((transaction) =>
        transaction.entries.map((entry) => [
          transaction.createdAt,
          transaction.type,
          transaction.reason,
          transaction.branchName ?? "",
          transaction.status,
          transaction.parties
            .filter((party) => party.role === "SENDER")
            .map((party) => `${party.name} ${party.details}`)
            .join("; "),
          transaction.parties
            .filter((party) => party.role === "RECEIVER")
            .map((party) => `${party.name} ${party.details}`)
            .join("; "),
          transaction.externalTransfer?.externalReference ?? "",
          entry.direction,
          entry.amount,
          entry.currency,
          entry.accountLabel,
        ]),
      ),
    ];
    const csv = rows
      .map((row) =>
        row
          .map((value) => {
            const safeValue = /^[=+\-@]/.test(value) ? `'${value}` : value;
            return `"${safeValue.replaceAll('"', '""')}"`;
          })
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "apex-transactions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account history</p>
          <h1>Transactions</h1>
          <p>Search and export ledger activity for your accounts.</p>
        </div>
        <button
          className={styles.buttonSecondary}
          disabled={transactions.length === 0}
          onClick={exportTransactions}
          type="button"
        >
          Export CSV
        </button>
      </header>

      <div className={styles.filterBar}>
        <input
          aria-label="Search transaction descriptions"
          onChange={(event) => {
            setLoading(true);
            setSearch(event.target.value);
          }}
          placeholder="Search transactions"
          type="search"
          value={search}
        />
        <select
          aria-label="Filter by transaction direction"
          onChange={(event) => {
            setLoading(true);
            setDirection(event.target.value);
          }}
          value={direction}
        >
          <option value="">All activity</option>
          <option value="credit">Credits</option>
          <option value="debit">Debits</option>
        </select>
      </div>

      <section aria-busy={loading} aria-label="Transaction list" className={styles.listPanel}>
        {error && <p className={styles.alert} role="alert">{error}</p>}
        {loading ? (
          <ListingSkeleton label="transactions" rows={6} />
        ) : error ? (
          <p className={styles.emptyState}>Transactions are unavailable until they can be loaded.</p>
        ) : transactions.length === 0 ? (
          <p className={styles.emptyState}>No transactions match these filters.</p>
        ) : (
          <div className={styles.dataList}>
            {transactions.map((transaction) => (
              <article className={styles.dataRow} key={transaction.id}>
                <div>
                  <strong>{transactionDescription(transaction)}</strong>
                  <small>{transactionTypeLabel(transaction.type)}</small>
                  {transaction.branchName && <small>Branch: {transaction.branchName}</small>}
                  {transaction.externalTransfer && (
                    <small>
                      {transaction.externalTransfer.rail}
                      {transaction.externalTransfer.externalReference
                        ? ` · Ref ${transaction.externalTransfer.externalReference}`
                        : ""}
                    </small>
                  )}
                  <span
                    className={`${styles.pill} ${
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
                </div>
                <div>
                  <small>
                    <strong>Sender</strong>
                    {transaction.parties
                      .filter((party) => party.role === "SENDER")
                      .map((party, index) => (
                        <span key={`${transaction.id}-sender-${index}`}>
                          {party.name} · {party.details}
                        </span>
                      ))}
                    {transaction.parties.filter((party) => party.role === "SENDER").length === 0 && "—"}
                  </small>
                </div>
                <div>
                  <small>
                    <strong>Receiver</strong>
                    {transaction.parties
                      .filter((party) => party.role === "RECEIVER")
                      .map((party, index) => (
                        <span key={`${transaction.id}-receiver-${index}`}>
                          {party.name} · {party.details}
                        </span>
                      ))}
                    {transaction.parties.filter((party) => party.role === "RECEIVER").length === 0 && "—"}
                  </small>
                </div>
                <div>
                  {transaction.entries.map((entry, index) => (
                    <small key={`${transaction.id}-${index}`}>
                      <span className={styles.pill}>{entry.direction.toLowerCase()}</span>{" "}
                      {entry.currency}{" "}
                      {Number(entry.amount).toLocaleString("en-US", {
                        minimumFractionDigits: currencyMinorUnits(entry.currency),
                        maximumFractionDigits: currencyMinorUnits(entry.currency),
                      })}{" "}
                      · {entry.accountLabel}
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
        Only the latest 100 matching ledger transactions are shown.
      </p>
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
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
