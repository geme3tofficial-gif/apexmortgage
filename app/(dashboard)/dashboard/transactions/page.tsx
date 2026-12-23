"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { currencyMinorUnits, formatCurrencyAmount } from "@/lib/currencies";
import DashboardModal from "../dashboard-modal";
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
    accountHolderName?: string;
  }>;
};

export default function TransactionsPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedReceipt, setSelectedReceipt] = useState<Transaction | null>(null);
  const [openTransactionMenu, setOpenTransactionMenu] = useState<string | null>(null);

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
          transactionDescriptionOnly(transaction.reason),
          transaction.branchName ?? "",
          transaction.status,
          effectiveParties(transaction)
            .filter((party) => party.role === "SENDER")
            .map((party) => `${party.name} ${party.details}`)
            .join("; "),
          effectiveParties(transaction)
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

  function receiptReference(transaction: Transaction) {
    return transaction.externalTransfer?.externalReference || transaction.id;
  }

  function receiptAmount(transaction: Transaction) {
    const entry = transaction.entries[0];
    if (!entry) return "—";
    return `${entry.currency} ${Number(entry.amount).toLocaleString("en-US", {
      minimumFractionDigits: currencyMinorUnits(entry.currency),
      maximumFractionDigits: currencyMinorUnits(entry.currency),
    })}`;
  }

  function effectiveParties(transaction: Transaction) {
    const manual = manualTransferParties(transaction.reason);
    if (!manual) return transaction.parties;
    const resolveParty = (party: typeof manual.source, role: "SENDER" | "RECEIVER") => ({
      role,
      name: party.name,
      details: [
        party.accountType ? party.accountType.toLowerCase() : "",
        `•••• ${party.accountNumber.slice(-4)}`,
        party.bankName,
      ].filter(Boolean).join(" · "),
    });
    return [resolveParty(manual.source, "SENDER"), resolveParty(manual.destination, "RECEIVER")];
  }

  function partyNames(transaction: Transaction, role: "SENDER" | "RECEIVER") {
    return effectiveParties(transaction)
      .filter((party) => party.role === role)
      .map((party) => `${party.name}${party.details ? ` ${party.details}` : ""}`)
      .join("; ") || "—";
  }

  function partyDisplayNames(transaction: Transaction, role: "SENDER" | "RECEIVER") {
    return effectiveParties(transaction)
      .filter((party) => party.role === role)
      .map((party) => party.name)
      .join("; ") || "—";
  }

  function partyDetails(transaction: Transaction, role: "SENDER" | "RECEIVER") {
    return effectiveParties(transaction)
      .filter((party) => party.role === role)
      .map((party) => party.details)
      .filter(Boolean)
      .join("; ") || "—";
  }

  async function shareReceipt(transaction: Transaction) {
    const text = [
      "Surecrest Bank — Bank transfer receipt",
      `Status: ${transaction.status === "SUCCESSFUL" ? "Successful" : transaction.status === "FAILED" ? "Failed" : "In-progress"}`,
      `Reference: ${receiptReference(transaction)}`,
      `Date: ${formatDate(transaction.createdAt)}`,
      `Amount: ${receiptAmount(transaction)}`,
      `Sender: ${partyNames(transaction, "SENDER")}`,
      `Receiver: ${partyNames(transaction, "RECEIVER")}`,
      `Description: ${transactionDescription(transaction)}`,
    ].join("\n");

    if (navigator.share) {
      await navigator.share({ title: "Surecrest Bank transfer receipt", text });
      return;
    }
    await navigator.clipboard.writeText(text);
  }

  async function downloadReceipt(transaction: Transaction) {
    const { jsPDF } = await import("jspdf");
    const status =
      transaction.status === "SUCCESSFUL"
        ? "Successful"
        : transaction.status === "FAILED"
          ? "Failed"
          : "In-progress";
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    pdf.setFont("courier", "normal");
    pdf.setTextColor(23, 38, 58);
    pdf.setFontSize(18);
    pdf.text("SURECREST BANK", 20, 22);
    pdf.setFontSize(11);
    pdf.text("Bank transfer receipt", 20, 29);
    pdf.setDrawColor(214, 184, 90);
    pdf.setLineWidth(0.7);
    pdf.line(20, 34, 190, 34);

    pdf.setFillColor(237, 248, 241);
    pdf.setTextColor(32, 122, 72);
    pdf.rect(20, 41, 170, 12, "F");
    pdf.text(status, 105, 49, { align: "center" });

    const rows: Array<[string, string]> = [
      ["Reference", receiptReference(transaction)],
      ["Date & time", formatDate(transaction.createdAt)],
      ["Amount", receiptAmount(transaction)],
      ["Sender", partyNames(transaction, "SENDER")],
      ["Receiver", partyNames(transaction, "RECEIVER")],
      ["Description", transactionDescription(transaction)],
      ["Status", status],
    ];

    pdf.setTextColor(23, 38, 58);
    pdf.setFontSize(10);
    let y = 64;
    for (const [label, value] of rows) {
      pdf.setFont("courier", "bold");
      pdf.text(label, 20, y);
      pdf.setFont("courier", "normal");
      const lines = pdf.splitTextToSize(value, 105) as string[];
      pdf.text(lines, 85, y, { align: "left" });
      const rowHeight = Math.max(8, lines.length * 5 + 3);
      pdf.setDrawColor(237, 241, 245);
      pdf.line(20, y + rowHeight - 2, 190, y + rowHeight - 2);
      y += rowHeight;
    }

    pdf.save(`bank-transfer-${receiptReference(transaction).replace(/[^a-z0-9_-]/gi, "-")}.pdf`);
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
              <article
                className={`${styles.dataRow} ${
                  openTransactionMenu === transaction.id
                    ? styles.dataRowMenuOpen
                    : ""
                }`}
                key={transaction.id}
              >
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
                    {effectiveParties(transaction)
                      .filter((party) => party.role === "SENDER")
                      .map((party, index) => (
                        <span key={`${transaction.id}-sender-${index}`}>
                          <span className={styles.partyName}>{party.name}</span>
                          <span className={styles.partyDetails}>{party.details}</span>
                        </span>
                      ))}
                    {effectiveParties(transaction).filter((party) => party.role === "SENDER").length === 0 && "—"}
                  </small>
                </div>
                <div>
                  <small>
                    <strong>Receiver</strong>
                    {effectiveParties(transaction)
                      .filter((party) => party.role === "RECEIVER")
                      .map((party, index) => (
                        <span key={`${transaction.id}-receiver-${index}`}>
                          <span className={styles.partyName}>{party.name}</span>
                          <span className={styles.partyDetails}>{party.details}</span>
                        </span>
                      ))}
                    {effectiveParties(transaction).filter((party) => party.role === "RECEIVER").length === 0 && "—"}
                  </small>
                </div>
                <div>
                  {transaction.entries.map((entry, index) => (
                    <small
                      className={
                        entry.direction === "CREDIT"
                          ? styles.creditAmount
                          : styles.debitAmount
                      }
                      key={`${transaction.id}-${index}`}
                    >
                      <span className={styles.transactionDirection}>
                        {entry.direction.toLowerCase()}
                      </span>
                      <span className={styles.transactionAmount}>
                        {formatCurrencyAmount(entry.amount, entry.currency)}
                      </span>
                    </small>
                  ))}
                </div>
                <div className={styles.receiptActions}>
                  <time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time>
                  <div className={styles.transactionMenu}>
                    <button
                      aria-expanded={openTransactionMenu === transaction.id}
                      aria-haspopup="menu"
                      aria-label={`Actions for transaction ${transaction.id.slice(0, 8)}`}
                      className={styles.transactionMenuButton}
                      onClick={() =>
                        setOpenTransactionMenu((current) =>
                          current === transaction.id ? null : transaction.id,
                        )
                      }
                      type="button"
                    >
                      <span aria-hidden="true" className={styles.verticalEllipsis}>⋮</span>
                    </button>
                    {openTransactionMenu === transaction.id && (
                      <div className={styles.transactionMenuPanel} role="menu">
                        <button role="menuitem" onClick={() => { setSelectedReceipt(transaction); setOpenTransactionMenu(null); }} type="button">
                          View receipt
                        </button>
                        <button role="menuitem" onClick={() => { void shareReceipt(transaction); setOpenTransactionMenu(null); }} type="button">
                          Share
                        </button>
                        <button role="menuitem" onClick={() => { void downloadReceipt(transaction); setOpenTransactionMenu(null); }} type="button">
                          Download
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <p className={styles.disclaimer}>
        Only the latest 100 matching ledger transactions are shown.
      </p>
      {selectedReceipt && (
        <DashboardModal onClose={() => setSelectedReceipt(null)} title="Bank transfer receipt">
          <div className={styles.transferReceipt}>
            <header className={styles.receiptHeader}>
              <Image alt="" className={styles.receiptEmblem} height={44} src="/images/surecrest-emblem-navy-gold.png" width={44} />
              <div>
                <strong>Surecrest Bank</strong>
                <span>Bank transfer receipt</span>
              </div>
            </header>
            <div className={styles.receiptStatus}>
              {selectedReceipt.status === "SUCCESSFUL"
                ? "Transaction successful"
                : selectedReceipt.status === "FAILED"
                  ? "Transaction failed"
                  : "Transaction in-progress"}
            </div>
            <dl className={styles.receiptDetails}>
              <div><dt>Reference</dt><dd>{receiptReference(selectedReceipt)}</dd></div>
              <div><dt>Date &amp; time</dt><dd>{formatDate(selectedReceipt.createdAt)}</dd></div>
              <div><dt>Amount</dt><dd>{receiptAmount(selectedReceipt)}</dd></div>
              <div><dt>Sender name</dt><dd>{partyDisplayNames(selectedReceipt, "SENDER")}</dd></div>
              <div><dt>Sender account</dt><dd>{partyDetails(selectedReceipt, "SENDER")}</dd></div>
              <div><dt>Receiver name</dt><dd>{partyDisplayNames(selectedReceipt, "RECEIVER")}</dd></div>
              <div><dt>Receiver account</dt><dd>{partyDetails(selectedReceipt, "RECEIVER")}</dd></div>
              <div><dt>Description</dt><dd>{transactionDescription(selectedReceipt)}</dd></div>
              <div><dt>Status</dt><dd>{selectedReceipt.status === "SUCCESSFUL" ? "Successful" : selectedReceipt.status === "FAILED" ? "Failed" : "In-progress"}</dd></div>
            </dl>
            <div className={styles.modalActions}>
              <button className={styles.buttonSecondary} onClick={() => void shareReceipt(selectedReceipt)} type="button">Share receipt</button>
              <button className={styles.buttonSecondary} onClick={() => void downloadReceipt(selectedReceipt)} type="button">Download receipt</button>
              <button className={styles.buttonPrimary} onClick={() => window.print()} type="button">Print receipt</button>
            </div>
          </div>
        </DashboardModal>
      )}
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

function transactionDescriptionOnly(reason: string) {
  const normalized = reason.trim();
  const fromMarker = normalized.search(/\s+\|\s+From\s+/i);
  if (fromMarker >= 0) return normalized.slice(0, fromMarker).trim();
  const legacyFromMarker = normalized.search(/\s+From\s+.+?\s+\([^)]*,[^)]*\)\s+to\s+/i);
  if (legacyFromMarker >= 0) return normalized.slice(0, legacyFromMarker).trim();
  return normalized;
}

function manualTransferParties(reason: string) {
  const markerIndex = reason.search(/\s+\|\s+From\s+/i);
  if (markerIndex < 0) return null;
  const partiesText = reason.slice(markerIndex).match(/\|\s+From\s+([\s\S]*)$/i);
  if (!partiesText) return null;
  const parties = partiesText[1];
  const toIndex = parties.lastIndexOf(" to ");
  if (toIndex < 0) return null;
  const parseParty = (party: string) => {
    const match = party.match(/^(.+?) \(([^,]+), ([^)]+)\)$/);
    if (!match) return null;
    const [, namedParty, accountNumber, bankName] = match;
    const accountType = ["Checking", "Current", "Savings", "Corporate"].find((type) =>
      namedParty.startsWith(`${type} `),
    );
    return {
      name: accountType ? namedParty.slice(accountType.length + 1) : namedParty,
      accountNumber,
      bankName,
      accountType,
    };
  };
  const source = parseParty(parties.slice(0, toIndex));
  const destination = parseParty(parties.slice(toIndex + 4));
  if (!source || !destination) return null;
  return { source, destination };
}

function transactionDescription(transaction: { type: string; reason: string }) {
  if (
    transaction.type === "ADMIN_ADJUSTMENT" ||
    transaction.type === "COUNTER_DEPOSIT" ||
    transaction.type === "COUNTER_WITHDRAWAL"
  ) {
    return transactionTypeLabel(transaction.type);
  }
  return transactionDescriptionOnly(transaction.reason) || transactionTypeLabel(transaction.type);
}
