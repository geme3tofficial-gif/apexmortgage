"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "../dashboard.module.css";

type AppealData = {
  email: string | null;
  accounts: Array<{
    id: string;
    accountType: string;
    accountNumberLastFour: string;
  }>;
  securityQuestions: Array<{ key: "answer1" | "answer2"; prompt: string }> | null;
  appeals: Array<{
    id: string;
    accountId: string;
    accountType: string;
    status: string;
    createdAt: string;
  }>;
};

export default function SuspensionAppealPage() {
  const router = useRouter();
  const [data, setData] = useState<AppealData | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadAppeals = useCallback(async () => {
    const response = await fetch("/api/account/suspension-appeals", {
      cache: "no-store",
    });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as AppealData & { error?: string };
    if (!response.ok) {
      throw new Error(result.error ?? "Could not load your appeal details.");
    }
    setData(result);
    setEmail(result.email ?? "");
    setLoading(false);
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/account/suspension-appeals", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }
        const result = (await response.json()) as AppealData & { error?: string };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load your appeal details.");
        }
        return result;
      })
      .then((result) => {
        if (!active || !result) return;
        setData(result);
        setEmail(result.email ?? "");
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load your appeal details.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function submitAppeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const body = Object.fromEntries(formData.entries());

    try {
      const response = await fetch("/api/account/suspension-appeals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not submit your appeal.");
      }
      setSuccess(true);
      await loadAppeals();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not submit your appeal.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Account access</p>
          <h1>Request a transfer review</h1>
          <p>Send your details securely to our account review team.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {success && (
        <p className={styles.success} role="status">
          Thank you. Your request has been submitted. Please allow 3–5 business days for review.
        </p>
      )}

      {loading ? (
        <section className={styles.listPanel} aria-busy="true">
          <p className={styles.emptyState}>Loading appeal details…</p>
        </section>
      ) : data ? (
        <>
          {data.accounts.length === 0 ? (
            <section className={styles.listPanel}>
              <p className={styles.emptyState}>
                There are no transfer-suspended accounts available for review.
              </p>
            </section>
          ) : success ? null : (
            <section className={styles.listPanel}>
              <div className={styles.listPanelHeader}>
                <h2>Appeal details</h2>
                <p>All requests are reviewed by an administrator.</p>
              </div>
              {!data.securityQuestions && (
                <p className={styles.inlineNotice}>
                  Security questions are not enrolled for this account. Your request will be
                  sent for manual review.
                </p>
              )}
              <form className={styles.formGrid} onSubmit={(event) => void submitAppeal(event)}>
                <label className={styles.field}>
                  <span>Suspended account</span>
                  <select name="accountId" required>
                    <option value="">Select an account</option>
                    {data.accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.accountType.toLowerCase()} · ending {account.accountNumberLastFour}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>Email address</span>
                  <input
                    autoComplete="email"
                    maxLength={254}
                    name="email"
                    onChange={(event) => setEmail(event.currentTarget.value)}
                    required
                    type="email"
                    value={email}
                  />
                </label>
                {data.securityQuestions?.map((question) => (
                  <label className={styles.field} key={question.key}>
                    <span>{question.prompt}</span>
                    <input
                      autoComplete="off"
                      maxLength={200}
                      name={question.key}
                      required
                    />
                  </label>
                ))}
                <label className={styles.field}>
                  <span>Reason for requesting the transfer suspension to be lifted</span>
                  <textarea maxLength={4000} minLength={8} name="reason" required rows={5} />
                </label>
                <button className={styles.buttonPrimary} disabled={submitting} type="submit">
                  {submitting ? "Submitting..." : "Submit for review"}
                </button>
              </form>
            </section>
          )}

          <section className={styles.listPanel}>
            <div className={styles.listPanelHeader}>
              <h2>Your review requests</h2>
            </div>
            {data.appeals.length === 0 ? (
              <p className={styles.emptyState}>No review requests yet.</p>
            ) : (
              <div className={styles.dataList}>
                {data.appeals.map((appeal) => (
                  <article className={styles.dataRow} key={appeal.id}>
                    <div>
                      <strong>{appeal.accountType.toLowerCase()} transfer review</strong>
                      <small>{formatDate(appeal.createdAt)}</small>
                    </div>
                    <span className={styles.pill}>{appeal.status.replaceAll("_", " ")}</span>
                    <span />
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(value));
}
