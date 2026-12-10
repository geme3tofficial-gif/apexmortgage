"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import DashboardModal from "../dashboard-modal";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type Recipient = {
  id: string;
  accountHolderName: string;
  country: string;
  routingNumberLastFour: string;
  accountNumberLastFour: string;
  accountType: string;
  createdAt: string;
};

export default function RecipientsPage() {
  const router = useRouter();
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [search, setSearch] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Recipient | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const loadRecipients = useCallback(async () => {
    const response = await fetch("/api/account/recipients", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as {
      error?: string;
      recipients?: Recipient[];
    };
    if (!response.ok) throw new Error(result.error ?? "Could not load recipients.");
    setRecipients(result.recipients ?? []);
    setLoaded(true);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const refresh = () => {
      loadRecipients().catch((loadError: unknown) => {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load recipients.",
        );
        setLoading(false);
      });
    };
    refresh();
  }, [loadRecipients]);

  const filteredRecipients = useMemo(() => {
    const query = search.trim().toLowerCase();
    return recipients.filter((recipient) =>
      `${recipient.accountHolderName} ${recipient.country} ${recipient.accountNumberLastFour}`
        .toLowerCase()
        .includes(query),
    );
  }, [recipients, search]);

  async function addRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountHolderName: formData.get("accountHolderName"),
          country: formData.get("country"),
          routingNumber: formData.get("routingNumber"),
          accountNumber: formData.get("accountNumber"),
          accountType: formData.get("accountType"),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        recipient?: Recipient;
      };
      if (!response.ok) throw new Error(result.error ?? "Could not add this recipient.");

      form.reset();
      setIsAdding(false);
      setMessage(
        "Recipient added. Only the last four digits of bank identifiers are retained; transfers are simulated.",
      );
      await loadRecipients();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Could not add this recipient.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeRecipient() {
    if (!deleteTarget) return;
    setBusy(true);
    setError("");

    try {
      const response = await fetch(`/api/account/recipients/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const result = response.status === 204
        ? {}
        : (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not remove this recipient.");
      setDeleteTarget(null);
      setMessage("Recipient removed.");
      await loadRecipients();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Could not remove this recipient.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Manage payees</p>
          <h1>Recipients</h1>
          <p>Add and manage recipients for simulated transfers.</p>
        </div>
        <button
          className={styles.buttonPrimary}
          onClick={() => {
            setError("");
            setIsAdding(true);
          }}
          type="button"
        >
          Add a recipient
        </button>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <div className={styles.filterBar}>
        <input
          aria-label="Search recipients"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search recipients"
          type="search"
          value={search}
        />
      </div>

      <section aria-busy={loading} aria-label="Saved recipients" className={styles.listPanel}>
        {loading ? (
          <ListingSkeleton label="saved recipients" rows={4} />
        ) : !loaded ? (
          <p className={styles.emptyState}>Saved recipients could not be loaded.</p>
        ) : filteredRecipients.length === 0 ? (
          <p className={styles.emptyState}>
            {recipients.length === 0
              ? "You have not added any recipients yet."
              : "No recipients match your search."}
          </p>
        ) : (
          <div className={styles.dataList}>
            {filteredRecipients.map((recipient) => (
              <article className={styles.dataRow} key={recipient.id}>
                <div>
                  <strong>{recipient.accountHolderName}</strong>
                  <small>{recipient.country} · {recipient.accountType.toLowerCase()}</small>
                </div>
                <div>
                  <small>Routing ending {recipient.routingNumberLastFour}</small>
                  <small>•••• {recipient.accountNumberLastFour}</small>
                </div>
                <button
                  className={styles.buttonSecondary}
                  onClick={() => setDeleteTarget(recipient)}
                  type="button"
                >
                  Remove
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {isAdding && (
        <DashboardModal onClose={() => setIsAdding(false)} title="Add a recipient">
          <form className={styles.modalForm} onSubmit={(event) => void addRecipient(event)}>
            <p className={styles.demoNotice}>
              This is for demo transfers only. Full routing and account numbers are discarded after saving.
            </p>
            <label className={styles.field}>
              <span>Country</span>
              <select name="country" required>
                <option value="">Select a country</option>
                <option>Canada</option>
                <option>United States</option>
                <option>United Kingdom</option>
                <option>Germany</option>
                <option>France</option>
                <option>Australia</option>
                <option>Other</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>First name of account holder</span>
              <input autoComplete="off" maxLength={150} name="accountHolderName" required />
            </label>
            <label className={styles.field}>
              <span>Routing number</span>
              <input
                autoComplete="off"
                inputMode="text"
                maxLength={34}
                minLength={4}
                name="routingNumber"
                required
              />
            </label>
            <label className={styles.field}>
              <span>Account number</span>
              <input
                autoComplete="off"
                inputMode="text"
                maxLength={34}
                minLength={4}
                name="accountNumber"
                required
              />
            </label>
            <label className={styles.field}>
              <span>Account type</span>
              <select name="accountType" required>
                <option value="">Select account type</option>
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="current">Current</option>
              </select>
            </label>
            {error && <p className={styles.alert} role="alert">{error}</p>}
            <div className={styles.modalActions}>
              <button
                className={styles.buttonSecondary}
                onClick={() => setIsAdding(false)}
                type="button"
              >
                Cancel
              </button>
              <button className={styles.buttonPrimary} disabled={busy} type="submit">
                {busy ? "Saving..." : "Add recipient"}
              </button>
            </div>
          </form>
        </DashboardModal>
      )}

      {deleteTarget && (
        <DashboardModal onClose={() => setDeleteTarget(null)} title="Remove recipient?">
          <p className={styles.modalCopy}>
            Remove {deleteTarget.accountHolderName} from your saved recipients?
          </p>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          <div className={styles.modalActions}>
            <button
              className={styles.buttonSecondary}
              onClick={() => setDeleteTarget(null)}
              type="button"
            >
              Cancel
            </button>
            <button
              className={styles.buttonPrimary}
              disabled={busy}
              onClick={() => void removeRecipient()}
              type="button"
            >
              {busy ? "Removing..." : "Remove"}
            </button>
          </div>
        </DashboardModal>
      )}
    </main>
  );
}
