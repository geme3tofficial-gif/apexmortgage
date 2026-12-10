"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type LoanApplication = {
  id: string;
  loanType: string;
  status: string;
  createdAt: string;
};

export default function LoansPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [maximumBirthDate, setMaximumBirthDate] = useState<string | null>(null);

  useEffect(() => {
    startTransition(() => {
      setMaximumBirthDate(latestAdultDate());
    });
  }, []);

  const loadApplications = useCallback(async () => {
    const response = await fetch("/api/account/loans", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as {
      error?: string;
      applications?: LoanApplication[];
    };
    if (!response.ok) throw new Error(result.error ?? "Could not load loan requests.");
    setApplications(result.applications ?? []);
    setLoaded(true);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const refresh = () => {
      loadApplications().catch((loadError: unknown) => {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load loan requests.",
        );
        setLoading(false);
      });
    };
    refresh();
  }, [loadApplications]);

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanType: formData.get("loanType"),
          fullName: formData.get("fullName"),
          dateOfBirth: formData.get("dateOfBirth"),
          gender: formData.get("gender"),
          countryCode: formData.get("countryCode"),
          phoneNumber: formData.get("phoneNumber"),
          email: formData.get("email"),
          residentialAddress: formData.get("residentialAddress"),
          maritalStatus: formData.get("maritalStatus"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not submit the application.");

      form.reset();
      setMessage("Your request was recorded for review. This is not a loan approval or offer.");
      await loadApplications();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not submit the application.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Explore financing</p>
          <h1>Apply for a loan</h1>
          <p>Choose a loan category and provide your contact details for follow-up.</p>
        </div>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.listPanel}>
        <p className={styles.demoNotice}>
          Submitting saves an application request for review. It does not approve a loan or move funds.
        </p>
        <form className={styles.formStack} onSubmit={(event) => void submitApplication(event)}>
          <fieldset className={styles.choiceFieldset}>
            <legend>Loan type</legend>
            <label>
              <input defaultChecked name="loanType" required type="radio" value="personal" />
              <span>Personal loan</span>
            </label>
            <label>
              <input name="loanType" required type="radio" value="business" />
              <span>Business loan</span>
            </label>
          </fieldset>

          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>Full name</span>
              <input autoComplete="name" maxLength={200} name="fullName" required />
            </label>
            <label className={styles.field}>
              <span>Date of birth</span>
              <input
                autoComplete="bday"
                max={maximumBirthDate ?? undefined}
                name="dateOfBirth"
                required
                type="date"
              />
            </label>
            <label className={styles.field}>
              <span>Gender</span>
              <select name="gender" required>
                <option value="">Select</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>Marital status</span>
              <select name="maritalStatus" required>
                <option value="">Select</option>
                <option value="single">Single</option>
                <option value="married">Married</option>
                <option value="divorced">Divorced</option>
                <option value="widowed">Widowed</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>Country code</span>
              <input autoComplete="tel-country-code" maxLength={8} name="countryCode" placeholder="+1" required />
            </label>
            <label className={styles.field}>
              <span>Phone number</span>
              <input autoComplete="tel-national" maxLength={32} name="phoneNumber" required type="tel" />
            </label>
            <label className={styles.field}>
              <span>Email address</span>
              <input autoComplete="email" maxLength={254} name="email" required type="email" />
            </label>
            <label className={styles.field}>
              <span>Residential address</span>
              <input autoComplete="street-address" maxLength={255} name="residentialAddress" required />
            </label>
          </div>
          <div className={styles.formActions}>
            <button className={styles.buttonPrimary} disabled={busy} type="submit">
              {busy ? "Submitting..." : "Continue"}
            </button>
          </div>
        </form>
      </section>

      <section aria-busy={loading} className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Your loan requests</h2>
        </div>
        {loading ? (
          <ListingSkeleton label="loan requests" rows={3} />
        ) : !loaded ? (
          <p className={styles.emptyState}>Loan requests could not be loaded.</p>
        ) : applications.length === 0 ? (
          <p className={styles.emptyState}>No loan requests yet.</p>
        ) : (
          <div className={styles.dataList}>
            {applications.map((application) => (
              <article className={styles.dataRow} key={application.id}>
                <div>
                  <strong>{application.loanType.toLowerCase()} loan</strong>
                  <small>Request received {formatDate(application.createdAt)}</small>
                </div>
                <span className={styles.pill}>{application.status.replaceAll("_", " ")}</span>
                <span />
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function latestAdultDate() {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - 18);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(value));
}
