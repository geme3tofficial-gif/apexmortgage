"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ListingSkeleton } from "../dashboard-skeleton";
import SupportPanel from "../support-panel";
import styles from "../dashboard.module.css";

type Ticket = {
  id: string;
  subject: string;
  category: string;
  status: string;
  createdAt: string;
};

export default function SupportPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const loadTickets = useCallback(async () => {
    const response = await fetch("/api/account/support", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as {
      error?: string;
      tickets?: Ticket[];
    };
    if (!response.ok) throw new Error(result.error ?? "Could not load support requests.");
    setTickets(result.tickets ?? []);
    setLoaded(true);
    setLoading(false);
  }, [router]);

  const refreshTickets = useCallback(() => {
    loadTickets().catch((loadError: unknown) => {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load support requests.",
      );
      setLoading(false);
    });
  }, [loadTickets]);

  useEffect(() => {
    const refresh = () => {
      loadTickets().catch((loadError: unknown) => {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load support requests.",
        );
        setLoading(false);
      });
    };
    refresh();
  }, [loadTickets]);

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>We’re here to help</p>
          <h1>Support</h1>
          <p>Send a request or find an answer to a common question.</p>
        </div>
      </header>

      <section className={styles.listPanel}>
        <SupportPanel onSubmitted={refreshTickets} />
      </section>

      <section aria-busy={loading} className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Your support requests</h2>
        </div>
        {error && <p className={styles.alert} role="alert">{error}</p>}
        {loading ? (
          <ListingSkeleton label="support requests" rows={3} />
        ) : !loaded ? (
          <p className={styles.emptyState}>Support requests could not be loaded.</p>
        ) : tickets.length === 0 ? (
          <p className={styles.emptyState}>No support requests yet.</p>
        ) : (
          <div className={styles.dataList}>
            {tickets.map((ticket) => (
              <article className={styles.dataRow} key={ticket.id}>
                <div>
                  <strong>{ticket.subject}</strong>
                  <small>{ticket.category.toLowerCase()} · {formatDate(ticket.createdAt)}</small>
                </div>
                <span className={styles.pill}>{ticket.status.replaceAll("_", " ")}</span>
                <span />
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(value));
}
