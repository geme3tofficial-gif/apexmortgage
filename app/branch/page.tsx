"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyAmount } from "@/lib/currencies";
import styles from "./branch.module.css";

type BranchRequest = {
  id: string;
  type: string;
  status: string;
  amount: string;
  currency: string;
  reason: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewReason: string | null;
  customerName: string;
  accountNumberLastFour: string;
};

type BranchData = {
  branch: { id: string; name: string; currency: string; balance: string };
  requests: BranchRequest[];
};

export default function BranchPortalPage() {
  const router = useRouter();
  const [data, setData] = useState<BranchData | null>(null);
  const [direction, setDirection] = useState("DEPOSIT");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/branch/movements", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as BranchData & { error?: string };
    if (!response.ok) {
      throw new Error(result.error ?? "Could not load branch activity.");
    }
    setData(result);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      load()
        .catch((loadError: unknown) => {
          if (active) {
            setError(
              loadError instanceof Error
                ? loadError.message
                : "Could not load branch activity.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    refresh();
    return () => {
      active = false;
    };
  }, [load]);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/branch/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountNumber: form.get("accountNumber"),
          direction,
          amount: form.get("amount"),
          description: form.get("description"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not submit the counter request.");
      }

      formElement.reset();
      setMessage("Request submitted for administrator approval. No balances changed.");
      try {
        await load();
      } catch {
        setError("Request submitted, but branch activity could not be refreshed.");
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not submit the counter request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      setError("Could not sign out. Please try again.");
      return;
    }
    router.replace("/login");
  }

  return (
    <main className={styles.portal}>
      <header className={styles.portalHeader}>
        <div>
          <h1>Branch counter</h1>
          <p>
            {data
              ? `${data.branch.name} · ${data.branch.currency}`
              : "Surecrest Bank staff workspace"}
          </p>
        </div>
        <button className={styles.signOut} onClick={() => void signOut()} type="button">
          Sign out
        </button>
      </header>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.notice} role="status">{message}</p>}

      {data && (
        <div className={styles.content}>
          <section aria-labelledby="counter-heading" className={styles.panel}>
            <h2 id="counter-heading">Submit a counter request</h2>
            <p className={styles.notice}>
              Requests require administrator approval. The ledger and balances remain unchanged until approved.
            </p>
            <p>Branch cash balance</p>
            <p className={styles.balance}>
              {formatMoney(Number(data.branch.balance), data.branch.currency)}
            </p>
            <form className={styles.staffForm} onSubmit={(event) => void submitRequest(event)}>
              <label>
                <span>Customer account number</span>
                <input
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={34}
                  minLength={8}
                  name="accountNumber"
                  required
                />
              </label>
              <div className={styles.row}>
                <label>
                  <span>Request type</span>
                  <select
                    onChange={(event) => setDirection(event.target.value)}
                    value={direction}
                  >
                    <option value="DEPOSIT">Cash deposit</option>
                    <option value="WITHDRAWAL">Cash withdrawal</option>
                  </select>
                </label>
                <label>
                  <span>Amount ({data.branch.currency})</span>
                  <input
                    inputMode="decimal"
                    max="99999999999999999.99"
                    min={data.branch.currency === "JPY" ? "1" : "0.01"}
                    name="amount"
                    required
                    step={data.branch.currency === "JPY" ? "1" : "0.01"}
                    type="number"
                  />
                </label>
              </div>
              <label>
                <span>Request note</span>
                <textarea maxLength={500} name="description" placeholder="Optional" />
              </label>
              <div className={styles.actions}>
                <button disabled={busy} type="submit">
                  {busy ? "Submitting..." : "Submit for approval"}
                </button>
              </div>
            </form>
          </section>

          <section aria-labelledby="requests-heading" className={styles.panel}>
            <h2 id="requests-heading">Your recent requests</h2>
            {data.requests.length === 0 ? (
              <p className={styles.empty}>No counter requests yet.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Request</th>
                      <th>Status</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.requests.map((movement) => (
                      <tr key={movement.id}>
                        <td>
                          {movement.customerName}
                          <small>Account ending {movement.accountNumberLastFour}</small>
                        </td>
                        <td>
                          {formatMoney(Number(movement.amount), movement.currency)}
                          <small>{movement.type.replaceAll("_", " ").toLowerCase()}</small>
                        </td>
                        <td>
                          {movement.status.toLowerCase()}
                          {movement.reviewReason && <small>{movement.reviewReason}</small>}
                        </td>
                        <td>
                          {formatDate(movement.createdAt)}
                          <small>{movement.reason}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
      {loading && <p className={styles.feedback}>Loading branch account...</p>}
    </main>
  );
}

function formatMoney(value: number, currency: string) {
  return formatCurrencyAmount(value, currency);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
