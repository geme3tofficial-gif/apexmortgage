"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { formatCurrencyAmount } from "@/lib/currencies";
import styles from "../../admin.module.css";

type Branch = { id: string; name: string; currency: string; balance: string };
type CustomerAccount = {
  id: string;
  accountNumber?: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  balance: string;
  status?: string;
  verificationStatus?: string;
  isDemo?: boolean;
  userName: string;
  userEmail: string | null;
};
type Transaction = {
  id: string;
  type: string;
  reason: string;
  createdAt: string;
  adminActorEmail: string | null;
  entries: Array<{
    direction: string;
    amount: string;
    account: {
      accountId?: string;
      accountNumber?: string;
      accountNumberLastFour: string;
      accountType?: string;
      userId?: string;
      currency: string;
      userName: string;
    } | null;
    branch: { branchId?: string; name: string; currency: string } | null;
  }>;
};
type FundingData = {
  branches: Branch[];
  accounts: CustomerAccount[];
  transactions: Transaction[];
};

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

const fieldAliases: Record<string, string[]> = {
  accountNumber: ["account", "account number", "accountnumber", "account_no"],
  branch: ["branch", "branch name", "branchname"],
  direction: ["direction", "type", "transaction type"],
  amount: ["amount", "value"],
  description: ["description", "reason", "narration", "details"],
  transactionDate: ["date", "transaction date", "transactiondate", "posted date", "value date"],
  status: ["status", "transaction status", "payment status"],
  sourceAccountType: ["source account type", "source type", "sender account type", "from account type"],
  sourceAccountName: ["source name", "sender name", "source account name", "from name"],
  sourceAccountNumber: ["source number", "sender number", "source account number", "from account"],
  sourceBankName: ["source bank", "sender bank", "source bank name", "from bank"],
  destinationAccountType: ["destination account type", "destination type", "receiver account type", "to account type"],
  destinationAccountName: ["destination name", "receiver name", "destination account name", "to name"],
  destinationAccountNumber: ["destination number", "receiver number", "destination account number", "to account"],
  destinationBankName: ["destination bank", "receiver bank", "destination bank name", "to bank"],
};

function inferHeader(headers: string[], field: string) {
  const normalized = headers.map((header) => header.trim().toLowerCase());
  const aliases = [field, ...(fieldAliases[field] ?? [])].map((value) =>
    value.toLowerCase(),
  );
  const index = normalized.findIndex((header) => aliases.includes(header));
  return index >= 0 ? headers[index] : "";
}

function normalizeImportedDate(value: string): string {
  const input = value.trim();
  if (!input) return "";

  const isoMatch = input.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const date = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T12:00:00Z`);
    if (
      !Number.isNaN(date.getTime()) &&
      date.getUTCFullYear() === Number(year) &&
      date.getUTCMonth() + 1 === Number(month) &&
      date.getUTCDate() === Number(day)
    ) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }

  const numericMatch = input.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s.*)?$/);
  if (numericMatch) {
    const [, first, second, year] = numericMatch;
    const firstNumber = Number(first);
    const secondNumber = Number(second);
    const month = firstNumber > 12 ? secondNumber : firstNumber;
    const day = firstNumber > 12 ? firstNumber : secondNumber;
    const date = new Date(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T12:00:00Z`);
    if (
      !Number.isNaN(date.getTime()) &&
      date.getUTCFullYear() === Number(year) &&
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day
    ) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(input);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getUTCFullYear();
    const month = String(parsed.getUTCMonth() + 1).padStart(2, "0");
    const day = String(parsed.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  return input;
}

function normalizeImportedAmount(value: string): string {
  const normalized = value
    .trim()
    .replace(/[\s,$£€¥]/g, "")
    .replace(/\(([^)]+)\)/, "-$1");
  return normalized;
}

function humanizeField(field: string) {
  return field
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (character) => character.toUpperCase());
}

function parseManualTransferReason(reason: string) {
  const marker = " | From ";
  const markerIndex = reason.indexOf(marker);
  if (markerIndex < 0) return { description: reason, source: null, destination: null };
  const description = reason.slice(0, markerIndex);
  const parties = reason.slice(markerIndex + marker.length);
  const toIndex = parties.lastIndexOf(" to ");
  if (toIndex < 0) return { description, source: null, destination: null };
  const parseParty = (party: string) => {
    const match = party.match(/^(.+?) \(([^,]+), ([^)]+)\)$/);
    if (!match) return null;
    const [, nameAndType, accountNumber, bankName] = match;
    const knownTypes = ["Checking", "Current", "Savings", "Corporate"];
    const type = knownTypes.find((candidate) =>
      nameAndType.startsWith(`${candidate} `),
    );
    return {
      name: type ? nameAndType.slice(type.length + 1) : nameAndType,
      accountType: type ?? "",
      accountNumber,
      bankName,
    };
  };
  return {
    description,
    source: parseParty(parties.slice(0, toIndex)),
    destination: parseParty(parties.slice(toIndex + 4)),
  };
}

async function readJsonResponse(response: Response): Promise<{ data: Record<string, unknown>; contentType: string }> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (!text) return { data: {}, contentType };
  try {
    return { data: JSON.parse(text) as Record<string, unknown>, contentType };
  } catch {
    const preview = text.replace(/\s+/g, " ").trim().slice(0, 160);
    throw new Error(
      `Server returned non-JSON (${response.status} ${response.statusText || "request failed"})${preview ? `: ${preview}` : "."}`,
    );
  }
}

export default function CounterTransactionsPage() {
  const router = useRouter();
  const [data, setData] = useState<FundingData | null>(null);
  const [tab, setTab] = useState<"single" | "bulk">("single");
  const [accountQuery, setAccountQuery] = useState("");
  const [searchedAccounts, setSearchedAccounts] = useState<CustomerAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<CustomerAccount | null>(null);
  const [sourceAccountType, setSourceAccountType] = useState("Surecrest");
  const [sourceAccountName, setSourceAccountName] = useState("");
  const [sourceAccountNumber, setSourceAccountNumber] = useState("");
  const [sourceBankName, setSourceBankName] = useState("");
  const [destinationAccountType, setDestinationAccountType] = useState("Surecrest");
  const [destinationAccountName, setDestinationAccountName] = useState("");
  const [destinationAccountNumber, setDestinationAccountNumber] = useState("");
  const [destinationBankName, setDestinationBankName] = useState("");
  const [accountSearchStatus, setAccountSearchStatus] = useState<
    "idle" | "loading" | "results" | "empty"
  >("idle");
  const [accountSearchError, setAccountSearchError] = useState("");
  const [accountId, setAccountId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [direction, setDirection] = useState("CREDIT");
  const [actionTab, setActionTab] = useState<"DEPOSIT" | "WITHDRAWAL" | "TRANSFER">("DEPOSIT");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [transactionDate, setTransactionDate] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("SUCCESSFUL");
  const [accountFilter, setAccountFilter] = useState("");
  const [accountIdFilter, setAccountIdFilter] = useState("");
  const [accountNumberFilter, setAccountNumberFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [bulkBranchSource, setBulkBranchSource] = useState<"mapped" | "existing">("mapped");
  const [existingBulkBranchId, setExistingBulkBranchId] = useState("");
  const [bulkStatus, setBulkStatus] = useState("");
  const addTransactionsDialogRef = useRef<HTMLDialogElement>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/funding", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    const result = (await response.json()) as FundingData & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Could not load transactions.");
    setData(result);
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().catch((loadError: unknown) =>
      setError(loadError instanceof Error ? loadError.message : "Could not load transactions."),
    );
  }, [load]);

  useEffect(() => {
    if (!error && !message) return;
    const timeout = window.setTimeout(() => {
      setError("");
      setMessage("");
    }, 7000);
    return () => window.clearTimeout(timeout);
  }, [error, message]);

  async function searchAccounts() {
    if (accountQuery.trim().length < 2) {
      setSearchedAccounts([]);
      setAccountSearchStatus("idle");
      setAccountSearchError("Enter at least 2 characters to search.");
      return;
    }
    setSelectedAccount(null);
    setAccountId("");
    setAccountSearchStatus("loading");
    setAccountSearchError("");
    try {
      const response = await fetch(
        `/api/admin/accounts?q=${encodeURIComponent(accountQuery.trim())}`,
        { cache: "no-store" },
      );
      const result = (await response.json()) as
        | {
            accounts?: CustomerAccount[];
            error?: string;
          }
        | (FundingData & { error?: string });
      if (!response.ok) throw new Error(result.error ?? "Could not search accounts.");
      const accounts = "accounts" in result ? (result.accounts ?? []) : [];
      setSearchedAccounts(accounts);
      setAccountSearchStatus(accounts.length > 0 ? "results" : "empty");
    } catch (searchError) {
      setSearchedAccounts([]);
      setAccountSearchStatus("idle");
      setAccountSearchError(
        searchError instanceof Error
          ? searchError.message
          : "Could not search accounts.",
      );
    }
  }

  async function submitSingle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      direction === "TRANSFER" &&
      (!sourceAccountName.trim() ||
        !sourceAccountNumber.trim() ||
        !sourceBankName.trim() ||
        !destinationAccountName.trim() ||
        !destinationAccountNumber.trim() ||
        !destinationBankName.trim())
    ) {
      setError("Enter source and destination account name, number, and bank.");
      return;
    }
    if (direction !== "TRANSFER" && !accountId) {
      setError("Find and select a customer account first.");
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
          accountId: direction === "TRANSFER" ? undefined : accountId,
          sourceAccountId: undefined,
          destinationAccountId: undefined,
          manualTransfer:
            direction === "TRANSFER"
              ? {
                  sourceAccountType,
                  sourceAccountName,
                  sourceAccountNumber,
                  sourceBankName,
                  destinationAccountType,
                  destinationAccountName,
                  destinationAccountNumber,
                  destinationBankName,
                }
              : undefined,
          branchCashAccountId: branchId,
          direction,
          amount,
          description,
          transactionDate,
          status: transactionStatus,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not add transaction.");
      setMessage("Counter transaction posted.");
      setAmount("");
      setDescription("");
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not add transaction.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadSheet(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    let parsed: string[][];
    const fileName = file.name.toLowerCase();
    if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setError("The selected Excel workbook has no worksheets.");
        return;
      }
      const sheetRows = XLSX.utils.sheet_to_json<(string | number | boolean | Date | null)[]>(
        firstSheet,
        { header: 1, defval: "", raw: false },
      );
      parsed = sheetRows.map((row) =>
        row.map((value) => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "")),
      );
    } else {
      parsed = parseCsv(await file.text());
    }
    if (parsed.length < 2) {
      setError("The selected sheet has no data rows.");
      return;
    }
    const headers = parsed[0].map((header) => header.trim());
    const transactionDateHeaderIndex = headers.findIndex(
      (header) => inferHeader(headers, "transactionDate") === header,
    );
    const rows = parsed.slice(1).map((row) =>
      row.map((value, index) =>
        index === transactionDateHeaderIndex ? normalizeImportedDate(value) : value,
      ),
    );
    setCsvHeaders(headers);
    setCsvRows(rows);
    const fields =
      actionTab === "TRANSFER"
        ? [
            "sourceAccountType",
            "sourceAccountName",
            "sourceAccountNumber",
            "sourceBankName",
            "destinationAccountType",
            "destinationAccountName",
            "destinationAccountNumber",
            "destinationBankName",
            "branch",
            "amount",
            "transactionDate",
            "status",
            "description",
          ]
        : ["accountNumber", "branch", "amount", "transactionDate", "status", "description"];
    const usedHeaders = new Set<string>();
    setMapping(
      Object.fromEntries(
        fields.map((field) => {
          const inferred = inferHeader(headers, field);
          if (!inferred || usedHeaders.has(inferred)) return [field, ""];
          usedHeaders.add(inferred);
          return [field, inferred];
        }),
      ),
    );
    setError("");
  }

  async function submitBulk() {
    if (bulkBranchSource === "existing" && !existingBulkBranchId) {
      setError("Choose an existing branch for these transactions.");
      return;
    }
    const required =
      actionTab === "TRANSFER"
        ? [
            "sourceAccountName",
            "sourceAccountNumber",
            "sourceBankName",
            "destinationAccountName",
            "destinationAccountNumber",
            "destinationBankName",
            "amount",
            "transactionDate",
          ]
        : ["accountNumber", "amount", "transactionDate"];
    if (bulkBranchSource === "mapped") required.push("branch");
    const missing = required.filter((field) => !mapping[field]);
    if (missing.length > 0) {
      setError(`Map all required fields: ${missing.join(", ")}.`);
      return;
    }
    setBusy(true);
    setError("");
    setBulkStatus("");
    let success = 0;
    try {
      for (let index = 0; index < csvRows.length; index += 1) {
        const row = csvRows[index];
        const value = (field: string) => {
          const mappedValue = row[csvHeaders.indexOf(mapping[field])]?.trim() ?? "";
          if (field === "transactionDate") return normalizeImportedDate(mappedValue);
          if (field === "amount") return normalizeImportedAmount(mappedValue);
          return mappedValue;
        };
        const branchName = value("branch");
        const rowAmount = value("amount");
        const rowDescription = value("description") || "Bulk counter transaction";
        const rowDate = value("transactionDate");
        const rowStatus = value("status").toUpperCase().replaceAll("-", "_") || "SUCCESSFUL";
        if (!/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(rowAmount)) {
          throw new Error(`Row ${index + 2}: "${rowAmount || "blank"}" is not a valid amount.`);
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rowDate)) {
          throw new Error(`Row ${index + 2}: "${rowDate || "blank"}" is not a valid transaction date.`);
        }
        if (rowDescription.trim().length < 8 || rowDescription.trim().length > 500) {
          throw new Error(`Row ${index + 2}: description must be 8 to 500 characters.`);
        }
        const branch =
          bulkBranchSource === "existing"
            ? data?.branches.find((item) => item.id === existingBulkBranchId)
            : data?.branches.find(
                (item) => item.name.toLowerCase() === branchName.toLowerCase(),
              );
        if (!branch) {
          throw new Error(
            bulkBranchSource === "existing"
              ? "The selected branch was not found."
              : `Row ${index + 2}: branch "${branchName}" was not found.`,
          );
        }
        let body: Record<string, unknown>;
        if (actionTab === "TRANSFER") {
          body = {
            branchCashAccountId: branch.id,
            direction: "TRANSFER",
            amount: rowAmount,
            description: rowDescription,
            transactionDate: rowDate,
            status: rowStatus,
            manualTransfer: {
              sourceAccountType: value("sourceAccountType"),
              sourceAccountName: value("sourceAccountName"),
              sourceAccountNumber: value("sourceAccountNumber"),
              sourceBankName: value("sourceBankName"),
              destinationAccountType: value("destinationAccountType"),
              destinationAccountName: value("destinationAccountName"),
              destinationAccountNumber: value("destinationAccountNumber"),
              destinationBankName: value("destinationBankName"),
            },
          };
        } else {
          const accountNumber = value("accountNumber");
          const searchResponse = await fetch(
            `/api/admin/accounts?q=${encodeURIComponent(accountNumber)}`,
            { cache: "no-store" },
          );
          const { data: searchData } = await readJsonResponse(searchResponse);
          if (!searchResponse.ok) {
            throw new Error(
              typeof searchData.error === "string"
                ? searchData.error
                : "Could not resolve a bulk account.",
            );
          }
          const accounts = Array.isArray(searchData.accounts)
            ? (searchData.accounts as CustomerAccount[])
            : [];
          const account =
            accounts.find((item) => item.accountNumber === accountNumber) ??
            (accountNumber.length <= 4
              ? accounts.filter(
                  (item) => item.accountNumberLastFour === accountNumber,
                )[0]
              : undefined);
          if (!account) throw new Error(`Row ${index + 2}: account "${accountNumber}" was not found.`);
          body = {
            accountId: account.id,
            branchCashAccountId: branch.id,
            direction: actionTab === "DEPOSIT" ? "CREDIT" : "DEBIT",
            amount: rowAmount,
            description: rowDescription,
            transactionDate: rowDate,
            status: rowStatus,
          };
        }
        const response = await fetch("/api/admin/funding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const { data: result } = await readJsonResponse(response);
        if (!response.ok) {
          const resultMessage =
            typeof result.error === "string"
              ? result.error
              : typeof result.message === "string"
                ? result.message
                : `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
          throw new Error(
            `Row ${index + 2}: ${
              resultMessage
            }`,
          );
        }
        success += 1;
        setBulkStatus(`${success} of ${csvRows.length} transactions posted`);
      }
      setMessage(`Bulk upload complete. ${success} transactions posted.`);
      await load();
    } catch (bulkError) {
      setError(bulkError instanceof Error ? bulkError.message : "Bulk upload failed.");
    } finally {
      setBusy(false);
    }
  }

  const filteredTransactions = useMemo(() => {
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59`) : null;
    return (data?.transactions ?? []).filter((transaction) => {
      const accountEntry = transaction.entries.find((entry) => entry.account)?.account;
      const branchEntry = transaction.entries.find((entry) => entry.branch)?.branch;
      const transactionDate = new Date(transaction.createdAt);
      return (
        (!accountFilter ||
          `${accountEntry?.userName ?? ""} ${accountEntry?.accountNumberLastFour ?? ""}`
            .toLowerCase()
            .includes(accountFilter.toLowerCase())) &&
        (!accountIdFilter ||
          (accountEntry?.accountId ?? "").toLowerCase().includes(accountIdFilter.toLowerCase()) ||
          (accountEntry?.userId ?? "").toLowerCase().includes(accountIdFilter.toLowerCase())) &&
        (!accountNumberFilter ||
          (accountEntry?.accountNumber ?? "")
            .toLowerCase()
            .includes(accountNumberFilter.toLowerCase()) ||
          (accountEntry?.accountNumberLastFour ?? "")
            .toLowerCase()
            .includes(accountNumberFilter.toLowerCase())) &&
        (typeFilter === "ALL" || transaction.type === typeFilter) &&
        (branchFilter === "ALL" || branchEntry?.name === branchFilter) &&
        (!from || transactionDate >= from) &&
        (!to || transactionDate <= to)
      );
    });
  }, [accountFilter, accountIdFilter, accountNumberFilter, branchFilter, data?.transactions, dateFrom, dateTo, typeFilter]);

  const eligibleAccounts = searchedAccounts;
  const allBulkFields =
    actionTab === "TRANSFER"
      ? [
        "sourceAccountType",
          "sourceAccountName",
          "sourceAccountNumber",
          "sourceBankName",
        "destinationAccountType",
          "destinationAccountName",
          "destinationAccountNumber",
          "destinationBankName",
          "branch",
          "amount",
          "transactionDate",
          "status",
          "description",
        ]
      : ["accountNumber", "branch", "amount", "transactionDate", "status", "description"];
  const bulkFields =
    bulkBranchSource === "existing"
      ? allBulkFields.filter((field) => field !== "branch")
      : allBulkFields;
  const requiredBulkFields =
    (actionTab === "TRANSFER"
      ? [
          "sourceAccountName",
          "sourceAccountNumber",
          "sourceBankName",
          "destinationAccountName",
          "destinationAccountNumber",
          "destinationBankName",
          "branch",
          "amount",
          "transactionDate",
        ]
      : ["accountNumber", "branch", "amount", "transactionDate"]
    ).filter((field) => bulkBranchSource !== "existing" || field !== "branch");
  const mappedBulkFields = bulkFields.filter((field) => Boolean(mapping[field]));
  const unmappedBulkFields = bulkFields.filter((field) => !mapping[field]);
  const mappedCsvHeaders = new Set(
    Object.entries(mapping)
      .filter(([field]) => bulkBranchSource !== "existing" || field !== "branch")
      .map(([, header]) => header)
      .filter(Boolean),
  );
  const unmappedCsvHeaders = csvHeaders.filter((header) => !mappedCsvHeaders.has(header));
  const bulkReady =
    unmappedBulkFields.length === 0 &&
    (bulkBranchSource !== "existing" || Boolean(existingBulkBranchId));

  const renderMappingField = (field: string) => {
    const isMapped = Boolean(mapping[field]);
    const isRequired = requiredBulkFields.includes(field);
    return (
      <label
        key={field}
        className={`${styles.mappingField} ${isMapped ? styles.mappingFieldMapped : styles.mappingFieldUnmapped}`}
      >
        <span className={styles.mappingFieldHeading}>
          <strong>{humanizeField(field)}</strong>
          <span className={isRequired ? styles.requiredFieldBadge : styles.optionalFieldBadge}>
            {isRequired ? "Required" : "Optional"}
          </span>
        </span>
        <select
          value={mapping[field] ?? ""}
          onChange={(event) =>
            setMapping((current) => ({ ...current, [field]: event.target.value }))
          }
        >
          <option value="">Not mapped</option>
          {csvHeaders.map((header) => {
            const usedByAnotherField = Object.entries(mapping).some(
              ([mappedField, mappedHeader]) =>
                mappedField !== field && mappedHeader === header,
            );
            return (
              <option key={header} value={header} disabled={usedByAnotherField}>
                {header}{usedByAnotherField ? " (already mapped)" : ""}
              </option>
            );
          })}
        </select>
        <small>{isMapped ? `Mapped to “${mapping[field]}”` : "Choose a CSV column"}</small>
      </label>
    );
  };

  return (
    <div className={styles.dashboard}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Branch operations</p>
          <h1>Counter Transactions</h1>
          <p>Post direct over-counter transactions and upload bulk entries.</p>
        </div>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => {
            setTransactionDate(new Date().toISOString().slice(0, 10));
            addTransactionsDialogRef.current?.showModal();
          }}
        >
          Add transactions
        </button>
      </header>

      {error && <div className={styles.readOnlyNotice}>{error}</div>}
      {message && <div className={styles.readOnlyNotice}>{message}</div>}

      <dialog
        aria-labelledby="counter-add-title"
        className={styles.counterTransactionDialog}
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) {
            addTransactionsDialogRef.current?.close();
          }
        }}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        ref={addTransactionsDialogRef}
      >
        {(error || message) && (
          <div
            className={`${styles.counterToast} ${error ? styles.counterToastError : styles.counterToastSuccess}`}
            role={error ? "alert" : "status"}
          >
            <span>{error || message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => {
                setError("");
                setMessage("");
              }}
            >
              ×
            </button>
          </div>
        )}
        <header className={styles.managementHeader}>
          <div>
            <h2 id="counter-add-title">Add transactions</h2>
            <p>Single entry or CSV sheet upload.</p>
          </div>
          <button
            aria-label="Close dialog"
            className={styles.modalClose}
            disabled={busy}
            onClick={() => addTransactionsDialogRef.current?.close()}
            type="button"
          >
            ×
          </button>
        </header>
        <div style={{ display: "flex", gap: 8, padding: "16px 21px 0" }}>
          <button type="button" className={tab === "single" ? styles.primaryButton : styles.secondaryButton} onClick={() => setTab("single")}>Single</button>
          <button type="button" className={tab === "bulk" ? styles.primaryButton : styles.secondaryButton} onClick={() => setTab("bulk")}>Bulk upload</button>
        </div>

        {tab === "single" ? (
          <form className={styles.counterForm} onSubmit={submitSingle}>
            <div className={styles.transactionActionTabs} role="tablist" aria-label="Transaction action">
              {(["DEPOSIT", "WITHDRAWAL", "TRANSFER"] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  role="tab"
                  aria-selected={actionTab === action}
                  className={actionTab === action ? styles.transactionActionTabActive : ""}
                  onClick={() => {
                    setActionTab(action);
                    setDirection(
                      action === "DEPOSIT"
                        ? "CREDIT"
                        : action === "WITHDRAWAL"
                          ? "DEBIT"
                          : "TRANSFER",
                    );
                    setError("");
                    setMessage("");
                  }}
                >
                  {action.charAt(0) + action.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            {direction !== "TRANSFER" && (
            <div className={styles.accountPicker}>
              <div className={styles.accountPickerHeading}>
                <div>
                  <span>Find customer account</span>
                  <p>Search by name, email, or account number.</p>
                </div>
              </div>
              <div className={styles.accountSearchControls}>
                <input
                  value={accountQuery}
                  onChange={(event) => {
                    setAccountQuery(event.target.value);
                    setAccountId("");
                    setSelectedAccount(null);
                    setSearchedAccounts([]);
                    if (accountSearchStatus !== "idle") setAccountSearchStatus("idle");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void searchAccounts();
                    }
                  }}
                  placeholder="Start typing a customer or account"
                />
                <button type="button" className={styles.primaryButton} onClick={() => void searchAccounts()} disabled={accountSearchStatus === "loading"}>
                  {accountSearchStatus === "loading" ? "Searching…" : "Search"}
                </button>
              </div>
              {accountSearchError && <p className={styles.accountSearchMessage} role="alert">{accountSearchError}</p>}
              {accountSearchStatus === "empty" && <p className={styles.accountSearchMessage}>No accounts found. Try another name or number.</p>}
              {accountSearchStatus === "results" && (
                <div className={styles.accountSearchResults}>
                  {eligibleAccounts.map((account) => (
                    <button
                      type="button"
                      key={account.id}
                      className={`${styles.accountSearchResult} ${accountId === account.id ? styles.accountSearchResultSelected : ""}`}
                      disabled={
                        account.status !== undefined && account.status !== "ACTIVE" ||
                        account.verificationStatus !== undefined && account.verificationStatus !== "VERIFIED" ||
                        Boolean(account.isDemo)
                      }
                      onClick={() => {
                        setAccountId(account.id);
                        setSelectedAccount(account);
                        setAccountQuery(
                          `${account.userName} · ${account.accountType} · ${account.accountNumber ?? account.accountNumberLastFour} · ${account.currency}`,
                        );
                        setSearchedAccounts([]);
                        setAccountSearchStatus("idle");
                        setAccountSearchError("");
                      }}
                    >
                      <span className={styles.accountResultAvatar}>{account.userName.slice(0, 1).toUpperCase()}</span>
                      <span>
                        <strong>{account.userName}</strong>
                        <small>
                          {account.userEmail ?? "No email"} · {account.accountType} · {account.accountNumber ?? account.accountNumberLastFour}
                        </small>
                      </span>
                      <b>{account.currency}</b>
                    </button>
                  ))}
                </div>
              )}
              {selectedAccount && (
                <div className={styles.selectedAccount}>
                  <span>{direction === "TRANSFER" ? "Source account" : "Selected account"}</span>
                  <strong>
                    {selectedAccount.userName} · {selectedAccount.accountType} · {selectedAccount.accountNumber ?? selectedAccount.accountNumberLastFour}
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountId("");
                      setSelectedAccount(null);
                      setAccountQuery("");
                      setSearchedAccounts([]);
                      setAccountSearchStatus("idle");
                    }}
                  >
                    Change
                  </button>
                </div>
              )}
            </div>
            )}
            <label>
              <span>Branch</span>
              <select
                value={branchId}
                onChange={(event) => {
                  const nextBranchId = event.target.value;
                  setBranchId(nextBranchId);
                }}
                required
              >
                <option value="">Select branch</option>
                {data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.currency})</option>)}
              </select>
            </label>
            {direction === "TRANSFER" && (
              <>
                <div className={styles.transferPartyFields}>
                  <h3>Source account</h3>
                  <label><span>Source account type</span><select value={sourceAccountType} onChange={(event) => setSourceAccountType(event.target.value)} required><option value="Surecrest">Surecrest</option><option value="External">External</option></select></label>
                  <label><span>Source account name</span><input value={sourceAccountName} onChange={(event) => setSourceAccountName(event.target.value)} required /></label>
                  <label><span>Source account number</span><input value={sourceAccountNumber} onChange={(event) => setSourceAccountNumber(event.target.value)} required /></label>
                  <label><span>Source bank name</span><input value={sourceBankName} onChange={(event) => setSourceBankName(event.target.value)} required /></label>
                </div>
                <div className={styles.transferPartyFields}>
                  <h3>Destination account</h3>
                  <label><span>Destination account type</span><select value={destinationAccountType} onChange={(event) => setDestinationAccountType(event.target.value)} required><option value="Surecrest">Surecrest</option><option value="External">External</option></select></label>
                  <label><span>Destination account name</span><input value={destinationAccountName} onChange={(event) => setDestinationAccountName(event.target.value)} required /></label>
                  <label><span>Destination account number</span><input value={destinationAccountNumber} onChange={(event) => setDestinationAccountNumber(event.target.value)} required /></label>
                  <label><span>Destination bank name</span><input value={destinationBankName} onChange={(event) => setDestinationBankName(event.target.value)} required /></label>
                </div>
              </>
            )}
            <label><span>Amount</span><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
            <label><span>Transaction date</span><input type="date" value={transactionDate} onChange={(event) => setTransactionDate(event.target.value)} required /></label>
            <label><span>Status</span><select value={transactionStatus} onChange={(event) => setTransactionStatus(event.target.value)}><option value="SUCCESSFUL">Successful</option><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="FAILED">Failed</option></select></label>
            <label className={styles.counterReasonField}><span>Description</span><input value={description} onChange={(event) => setDescription(event.target.value)} minLength={8} maxLength={500} required /></label>
            <button className={`${styles.primaryButton} ${busy ? styles.loadingButton : ""}`} type="submit" disabled={busy}>
              {busy ? (
                <><span className={styles.buttonSpinner} aria-hidden="true" />Posting transaction...</>
              ) : (
                "Post transaction"
              )}
            </button>
          </form>
        ) : (
          <div style={{ display: "grid", gap: 16, padding: 21 }}>
            <div className={styles.transactionActionTabs} role="tablist" aria-label="Bulk transaction action">
              {(["DEPOSIT", "WITHDRAWAL", "TRANSFER"] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  role="tab"
                  aria-selected={actionTab === action}
                  className={actionTab === action ? styles.transactionActionTabActive : ""}
                  onClick={() => {
                    setActionTab(action);
                    setCsvHeaders([]);
                    setCsvRows([]);
                    setMapping({});
                    setBulkStatus("");
                  }}
                >
                  {action.charAt(0) + action.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <label className={styles.csvFilePicker}>
              <input type="file" accept=".csv,.xls,.xlsx,text/csv" onChange={(event) => void uploadSheet(event)} />
              <span className={styles.csvFilePickerIcon}>CSV</span>
              <span>
                <strong>{csvRows.length > 0 ? "Choose a different sheet" : "Choose CSV or Excel file"}</strong>
                <small>{csvRows.length > 0 ? `${csvRows.length} rows loaded · ${csvHeaders.join(", ")}` : "Upload .csv, .xls, or .xlsx; maximum practical size 10 MB"}</small>
              </span>
            </label>
            {csvHeaders.length > 0 && (
              <div className={styles.csvMappingWorkspace}>
                <div className={styles.csvMappingSummary}>
                  <div>
                    <strong>{mappedBulkFields.length} of {bulkFields.length} fields mapped</strong>
                    <small>{csvRows.length} rows loaded</small>
                  </div>
                  <span className={!bulkReady ? styles.mappingCountWarning : styles.mappingCountComplete}>
                    {!bulkReady
                      ? bulkBranchSource === "existing" && !existingBulkBranchId
                        ? "Choose an existing branch"
                        : `${unmappedBulkFields.length} fields need mapping`
                      : "Ready to post"}
                  </span>
                </div>

                <section className={styles.branchSourcePanel}>
                  <div className={styles.mappingSectionHeading}>
                    <div><strong>Branch source</strong><small>Map a branch column or apply one existing branch to every row</small></div>
                  </div>
                  <div className={styles.branchSourceToggle} role="group" aria-label="Choose bulk branch source">
                    <button
                      type="button"
                      className={bulkBranchSource === "mapped" ? styles.branchSourceActive : ""}
                      aria-pressed={bulkBranchSource === "mapped"}
                      onClick={() => setBulkBranchSource("mapped")}
                    >
                      Map from sheet
                    </button>
                    <button
                      type="button"
                      className={bulkBranchSource === "existing" ? styles.branchSourceActive : ""}
                      aria-pressed={bulkBranchSource === "existing"}
                      onClick={() => setBulkBranchSource("existing")}
                    >
                      Choose existing branch
                    </button>
                  </div>
                  {bulkBranchSource === "existing" ? (
                    <label className={styles.existingBranchPicker}>
                      <span>Existing branch</span>
                      <select value={existingBulkBranchId} onChange={(event) => setExistingBulkBranchId(event.target.value)}>
                        <option value="">Select branch</option>
                        {data?.branches.map((branch) => (
                          <option key={branch.id} value={branch.id}>{branch.name} ({branch.currency})</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className={styles.mappingEmptyState}>Branch will be read from the mapped CSV or Excel column for each row.</p>
                  )}
                </section>

                <section className={styles.csvColumnsPanel}>
                  <div className={styles.mappingSectionHeading}>
                    <div><strong>CSV columns</strong><small>Source fields found in this file</small></div>
                  </div>
                  <div className={styles.csvColumnChips}>
                    {csvHeaders.map((header) => (
                      <span
                        key={header}
                        className={mappedCsvHeaders.has(header) ? styles.csvColumnMapped : styles.csvColumnUnmapped}
                      >
                        {header}
                        <small>{mappedCsvHeaders.has(header) ? "Mapped" : "Not mapped"}</small>
                      </span>
                    ))}
                  </div>
                </section>

                <section className={styles.mappingSection}>
                  <div className={styles.mappingSectionHeading}>
                    <div><strong>Mapped fields</strong><small>Fields connected to a CSV column</small></div>
                    <span className={styles.mappingSectionCount}>{mappedBulkFields.length}</span>
                  </div>
                  {mappedBulkFields.length > 0 ? (
                    <div className={styles.mappingGrid}>{mappedBulkFields.map(renderMappingField)}</div>
                  ) : (
                    <p className={styles.mappingEmptyState}>No transaction fields have been mapped yet.</p>
                  )}
                </section>

                <section className={`${styles.mappingSection} ${styles.mappingSectionUnmapped}`}>
                  <div className={styles.mappingSectionHeading}>
                    <div><strong>Fields not mapped</strong><small>Choose a source column for each field</small></div>
                    <span className={styles.mappingSectionCount}>{unmappedBulkFields.length}</span>
                  </div>
                  {unmappedBulkFields.length > 0 ? (
                    <div className={styles.mappingGrid}>{unmappedBulkFields.map(renderMappingField)}</div>
                  ) : (
                    <p className={styles.mappingEmptyState}>Every transaction field is mapped.</p>
                  )}
                </section>

                {unmappedCsvHeaders.length > 0 && (
                  <p className={styles.unusedCsvNotice}>
                    <strong>{unmappedCsvHeaders.length} CSV {unmappedCsvHeaders.length === 1 ? "column is" : "columns are"} not used:</strong>{" "}
                    {unmappedCsvHeaders.join(", ")}
                  </p>
                )}
                <p className={styles.csvMappingHelp}>Map all required fields for {actionTab.toLowerCase()} transactions before posting.</p>
                <button type="button" className={`${styles.primaryButton} ${busy ? styles.loadingButton : ""}`} onClick={() => void submitBulk()} disabled={busy}>
                  {busy ? (
                    <><span className={styles.buttonSpinner} aria-hidden="true" />Posting transactions...</>
                  ) : (
                    `Post ${csvRows.length} transactions`
                  )}
                </button>
                {bulkStatus && <p>{bulkStatus}</p>}
              </div>
            )}
          </div>
        )}
      </dialog>

      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Transaction listing</h2><p>{filteredTransactions.length} matching transactions</p></div></div>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", padding: 21 }}>
          <label><span>Account name or ending</span><input value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)} /></label>
          <label><span>User / account ID</span><input value={accountIdFilter} onChange={(event) => setAccountIdFilter(event.target.value)} placeholder="Account or user UUID" /></label>
          <label><span>Account number</span><input value={accountNumberFilter} onChange={(event) => setAccountNumberFilter(event.target.value)} placeholder="Full or partial number" /></label>
          <label><span>Type</span><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="ALL">All types</option><option value="COUNTER_DEPOSIT">Counter deposit</option><option value="COUNTER_WITHDRAWAL">Counter withdrawal</option><option value="INTERNAL_TRANSFER">Transfer</option></select></label>
          <label><span>Branch</span><select value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)}><option value="ALL">All branches</option>{data?.branches.map((branch) => <option key={branch.id} value={branch.name}>{branch.name}</option>)}</select></label>
          <label><span>From</span><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label><span>To</span><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead><tr><th>Date</th><th>Account</th><th>Type</th><th>Branch</th><th>Amount</th><th>Description</th></tr></thead>
            <tbody>
              {filteredTransactions.map((transaction) => {
                const transactionAccounts = transaction.entries
                  .map((entry) => entry.account)
                  .filter((account): account is NonNullable<typeof account> => Boolean(account));
                const account = transactionAccounts[0];
                const branch = transaction.entries.find((entry) => entry.branch)?.branch;
                const amountEntry = transaction.entries[0];
                const manualTransfer = parseManualTransferReason(transaction.reason);
                return (
                  <tr key={transaction.id}>
                    <td>{new Date(transaction.createdAt).toLocaleString()}</td>
                    <td>
                      {manualTransfer.source && manualTransfer.destination ? (
                        <>
                          {manualTransfer.source.accountType && `${manualTransfer.source.accountType} `}{manualTransfer.source.name} ({manualTransfer.source.accountNumber})
                          <br />
                          → {manualTransfer.destination.accountType && `${manualTransfer.destination.accountType} `}{manualTransfer.destination.name} ({manualTransfer.destination.accountNumber})
                        </>
                      ) : transactionAccounts.length > 1 ? (
                        <>
                          {transactionAccounts[0]?.userName ?? "—"} → {transactionAccounts[1]?.userName ?? "—"}
                          <br />
                          {account?.accountNumber ?? account?.accountNumberLastFour} → {transactionAccounts[1]?.accountNumber ?? transactionAccounts[1]?.accountNumberLastFour}
                        </>
                      ) : (
                        account?.userName ?? "—"
                      )}
                      {account && !manualTransfer.source && transactionAccounts.length < 2 && (
                        <><br />{account.accountNumber ?? account.accountNumberLastFour} · {account.accountType ?? "Account"}</>
                      )}
                    </td>
                    <td>
                      {transaction.type === "COUNTER_DEPOSIT"
                        ? "Deposit"
                        : transaction.type === "COUNTER_WITHDRAWAL"
                          ? "Withdrawal"
                          : "Transfer"}
                    </td>
                    <td>{branch?.name ?? "—"}</td>
                    <td>{amountEntry ? formatCurrencyAmount(amountEntry.amount, account?.currency ?? branch?.currency ?? "USD") : "—"}</td>
                    <td>{manualTransfer.description}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
