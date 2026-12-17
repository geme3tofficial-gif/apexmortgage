"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import DashboardModal from "../dashboard-modal";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type Recipient = {
  id: string;
  accountHolderName: string;
  accountNumberLastFour: string;
  accountType: string;
  rail: "ACH" | "WIRE" | "SWIFT" | null;
  bankName: string | null;
  country: string | null;
  internalAccount: { currency: string } | null;
  createdAt: string;
};

export default function RecipientsPage() {
  const router = useRouter();
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [search, setSearch] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [recipientRail, setRecipientRail] = useState("SURECREST");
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
      (
        `${recipient.accountHolderName} ${recipient.accountType} ${recipient.internalAccount?.currency ?? ""} ${recipient.accountNumberLastFour}` +
        ` ${recipient.rail ?? ""} ${recipient.bankName ?? ""} ${recipient.country ?? ""}`
      )
        .toLowerCase()
        .includes(query),
    );
  }, [recipients, search]);

  async function addRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const rail = String(formData.get("rail") ?? "SURECREST");
    const externalRecipient = Object.fromEntries(formData.entries());
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          rail === "SURECREST"
            ? { accountNumber: formData.get("accountNumber") }
            : { ...externalRecipient, rail },
        ),
      });
      const result = (await response.json()) as {
        error?: string;
        recipient?: Recipient;
      };
      if (!response.ok) throw new Error(result.error ?? "Could not add this recipient.");

      form.reset();
      setIsAdding(false);
      setRecipientRail("SURECREST");
      setMessage("Recipient added.");
      try {
        await loadRecipients();
      } catch {
        setError("Recipient added, but the list could not be refreshed.");
      }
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
      try {
        await loadRecipients();
      } catch {
        setError("Recipient removed, but the list could not be refreshed.");
      }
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
          <p>Save Surecrest accounts and external ACH, wire, or SWIFT beneficiaries.</p>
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
                  <small>
                    {recipient.rail
                      ? `${recipient.rail} · ${recipient.bankName ?? "Bank"} · ${recipient.country ?? ""}`
                      : `${recipient.accountType.toLowerCase()}${recipient.internalAccount
                          ? ` · ${recipient.internalAccount.currency}`
                          : ""}`}
                  </small>
                </div>
                <div>
                  <small>
                    {recipient.rail
                      ? `${recipient.rail === "SWIFT" ? "IBAN" : "Bank account"} ending ${recipient.accountNumberLastFour}`
                      : `Surecrest account ending ${recipient.accountNumberLastFour}`}
                  </small>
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
            <label className={styles.field}>
              <span>Transfer type</span>
              <select
                name="rail"
                onChange={(event) => setRecipientRail(event.target.value)}
                value={recipientRail}
              >
                <option value="SURECREST">Surecrest account</option>
                <option value="ACH">ACH (US bank)</option>
                <option value="WIRE">Wire (US bank)</option>
                <option value="SWIFT">SWIFT (international)</option>
              </select>
            </label>
            {recipientRail === "SURECREST" ? (
              <label className={styles.field}>
                <span>Surecrest account number</span>
                <input
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={34}
                  minLength={8}
                  name="accountNumber"
                  required
                />
              </label>
            ) : (
              <>
                <p className={styles.inlineNotice}>
                  External transfer details are encrypted. The app queues requests for admin
                  review; it does not connect to bank payment networks.
                </p>
                <label className={styles.field}>
                  <span>Recipient full legal name</span>
                  <input autoComplete="name" maxLength={150} name="accountHolderName" required />
                </label>
                <label className={styles.field}>
                  <span>Bank name</span>
                  <input autoComplete="organization" maxLength={150} name="bankName" required />
                </label>
                <label className={styles.field}>
                  <span>Bank country</span>
                  <input
                    autoComplete="country-name"
                    defaultValue={recipientRail === "SWIFT" ? "" : "United States"}
                    maxLength={100}
                    name="country"
                    required
                  />
                </label>
                {recipientRail !== "SWIFT" ? (
                  <>
                    <label className={styles.field}>
                      <span>Account type</span>
                      <select name="accountType" required>
                        <option value="CHECKING">Checking</option>
                        <option value="SAVINGS">Savings</option>
                        <option value="CURRENT">Current</option>
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>9-digit US routing number</span>
                      <input autoComplete="off" inputMode="numeric" maxLength={9} minLength={9} name="routingNumber" pattern="[0-9]{9}" required />
                    </label>
                    <label className={styles.field}>
                      <span>Account number</span>
                      <input autoComplete="off" maxLength={34} minLength={4} name="accountNumber" required />
                    </label>
                  </>
                ) : (
                  <>
                    <label className={styles.field}>
                      <span>SWIFT / BIC</span>
                      <input autoComplete="off" maxLength={11} minLength={8} name="swiftBic" pattern="[A-Za-z0-9]{8}([A-Za-z0-9]{3})?" required />
                    </label>
                    <label className={styles.field}>
                      <span>IBAN</span>
                      <input autoComplete="off" maxLength={34} minLength={8} name="iban" required />
                    </label>
                    <label className={styles.field}>
                      <span>Bank address</span>
                      <input autoComplete="street-address" maxLength={255} name="bankAddress" required />
                    </label>
                    <label className={styles.field}>
                      <span>Recipient address</span>
                      <input autoComplete="street-address" maxLength={255} name="recipientAddress" required />
                    </label>
                  </>
                )}
              </>
            )}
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
