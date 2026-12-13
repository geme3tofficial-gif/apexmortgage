"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminDashboardResponse } from "@/lib/admin/types";
import DeleteUserDialog from "./delete-user-dialog";
import ManagementModal from "./management-modal";
import styles from "../admin.module.css";

export default function AdminPage() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(
    null,
  );
  const [error, setError] = useState("");
  const [selectedAccount, setSelectedAccount] = useState<{
    userId: string;
    accountId: string;
  } | null>(null);
  const [deletingUser, setDeletingUser] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load the admin dashboard.");
    setDashboard((await response.json()) as AdminDashboardResponse);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/dashboard", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load the admin dashboard.");
        return (await response.json()) as AdminDashboardResponse;
      })
      .then((result) => {
        if (active && result) setDashboard(result);
      })
      .catch(() => {
        if (active) setError("Could not load the admin dashboard. Try again.");
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (!dashboard) {
    return (
      <div className={styles.errorState} role={error ? "alert" : undefined}>
        <h1>{error ? "We could not load the admin dashboard." : "Loading system overview..."}</h1>
        {error && (
          <>
            <p>{error}</p>
            <button
              className={styles.primaryButton}
              onClick={() => void loadDashboard().catch(() => setError("Could not load the admin dashboard. Try again."))}
              type="button"
            >
              Try again
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Operations</p>
          <h1>System overview</h1>
          <p>Click Manage to review an account and its owner.</p>
        </div>
        <span className={styles.readOnlyNotice}>
          Reviews are audited · balance changes are demo-only
        </span>
      </div>

      <section aria-label="Account metrics" className={styles.metrics}>
        <Metric label="Total accounts" value={dashboard.metrics.total} />
        <Metric label="Active" value={dashboard.metrics.active} />
        <Metric label="Restricted" value={dashboard.metrics.restricted} />
        <Metric label="Pending verification" value={dashboard.metrics.pending} />
      </section>

      <section aria-labelledby="accounts-heading" className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2 id="accounts-heading">Accounts</h2>
            <p>Showing the 50 most recently updated accounts.</p>
          </div>
        </div>
        {dashboard.accounts.length === 0 ? (
          <p className={styles.emptyState}>
            No accounts yet. Seed the development database with synthetic demo
            records using <code>npm run db:seed</code>.
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Account owner</th>
                  <th>Account</th>
                  <th>Status</th>
                  <th>Verification</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {dashboard.accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.user.firstName} {account.user.lastName}</strong>
                    </td>
                    <td>
                      {account.accountType.toLowerCase()} · ending{" "}
                      {account.accountNumberLastFour}
                    </td>
                    <td><StatusBadge value={account.status} /></td>
                    <td><StatusBadge value={account.verificationStatus} /></td>
                    <td>{formatDate(account.updatedAt)}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          className={styles.textButton}
                          onClick={() => setSelectedAccount({
                            userId: account.userId,
                            accountId: account.id,
                          })}
                          type="button"
                        >
                          Manage
                        </button>
                        <button
                          className={styles.textButton}
                          onClick={() =>
                            setDeletingUser({
                              id: account.userId,
                              name: `${account.user.firstName} ${account.user.lastName}`,
                            })
                          }
                          type="button"
                        >
                          Delete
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

      <section aria-labelledby="activity-heading" className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2 id="activity-heading">Recent admin activity</h2>
            <p>Account status, verification, profile, and balance changes.</p>
          </div>
        </div>
        {dashboard.recentActivity.length === 0 ? (
          <p className={styles.emptyState}>No admin changes have been recorded.</p>
        ) : (
          <ul className={styles.activityList}>
            {dashboard.recentActivity.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.action.replaceAll("_", " ").toLowerCase()}</strong>
                  <span>{entry.previousValue.toLowerCase()} → {entry.newValue.toLowerCase()}</span>
                </div>
                <span>Account ending {entry.accountNumberLastFour}</span>
                <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selectedAccount && (
        <ManagementModal
          focusAccountId={selectedAccount.accountId}
          onClose={() => setSelectedAccount(null)}
          onUpdated={loadDashboard}
          userId={selectedAccount.userId}
        />
      )}
      {deletingUser && (
        <DeleteUserDialog
          onClose={() => setDeletingUser(null)}
          onDeleted={async () => {
            try {
              await loadDashboard();
            } catch {
              setError(
                "The user data was deleted, but the dashboard could not be refreshed. Reload the page.",
              );
            }
          }}
          userId={deletingUser.id}
          userName={deletingUser.name}
        />
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <article className={styles.metricCard}>
      <span>{label}</span>
      <strong>{value.toLocaleString("en-US")}</strong>
    </article>
  );
}

function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`${styles.statusBadge} ${styles[`status${value}`] ?? ""}`}>
      {value.toLowerCase()}
    </span>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
