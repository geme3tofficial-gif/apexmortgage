"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import DeleteUserDialog from "../delete-user-dialog";
import ManagementModal from "../management-modal";
import styles from "../../admin.module.css";

type UserSummary = {
  id: string;
  email: string | null;
  firstName: string;
  lastName: string;
  country: string | null;
  city: string | null;
  updatedAt: string;
  locked: boolean;
  lockReason: string | null;
  accounts: Array<{
    id: string;
    accountNumberLastFour: string;
    accountType: string;
    currency: string;
    balance: string;
    status: string;
    verificationStatus: string;
    isDemo: boolean;
  }>;
};

type UsersResponse = {
  users: UserSummary[];
  page: number;
  total: number;
  totalPages: number;
};

export default function AdminUsersPage() {
  const router = useRouter();
  const [result, setResult] = useState<UsersResponse | null>(null);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page) });
    if (activeQuery) params.set("q", activeQuery);
    const response = await fetch(`/api/admin/users?${params}`, {
      cache: "no-store",
    });

    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }

    if (!response.ok) throw new Error("Could not load users.");
    setResult((await response.json()) as UsersResponse);
    setError("");
  }, [activeQuery, page, router]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page) });
    if (activeQuery) params.set("q", activeQuery);

    fetch(`/api/admin/users?${params}`, { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load users.");
        return (await response.json()) as UsersResponse;
      })
      .then((data) => {
        if (active && data) setResult(data);
      })
      .catch(() => {
        if (active) setError("Could not load users. Try again.");
      });

    return () => {
      active = false;
    };
  }, [activeQuery, page, router]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setActiveQuery(query.trim());
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Directory</p>
          <h1>Users</h1>
          <p>Review profiles, account status, and sign-in locks.</p>
        </div>
      </div>
      <section className={styles.panel}>
        <form className={styles.searchForm} onSubmit={submitSearch}>
          <label className={styles.loginField}>
            <span>Search users</span>
            <input
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or email"
              value={query}
            />
          </label>
          <button className={styles.primaryButton} type="submit">
            Search
          </button>
          <span className={styles.resultCount}>
            {result ? `${result.total} users` : "Loading users..."}
          </span>
        </form>
        {error && (
          <p className={styles.formError} role="alert">
            {error}{" "}
            <button type="button" onClick={() => void loadUsers()}>
              Retry
            </button>
          </p>
        )}
        {result && result.users.length === 0 ? (
          <p className={styles.emptyState}>No users match that search.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Location</th>
                  <th>Accounts</th>
                  <th>Security</th>
                  <th>Last updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {result?.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.firstName} {user.lastName}</strong>
                      <span>{user.email ?? "No email available"}</span>
                    </td>
                    <td>{[user.city, user.country].filter(Boolean).join(", ") || "—"}</td>
                    <td>
                      {user.accounts.length === 0
                        ? "No accounts"
                        : user.accounts.map((account) => (
                            <span key={account.id}>
                              {account.accountType.toLowerCase()} · {account.currency} ·
                              ending {account.accountNumberLastFour}
                              {account.isDemo ? " · demo" : ""}
                            </span>
                          ))}
                    </td>
                    <td>
                      <span className={user.locked ? styles.statusREJECTED : styles.statusVERIFIED}>
                        {user.lockReason === "ADMIN_LOGIN_REMOVED"
                          ? "Login removed"
                          : user.lockReason === "ADMIN_ACCOUNTS_CLOSED"
                            ? "Accounts closed"
                            : user.locked
                              ? "Locked"
                              : "Clear"}
                      </span>
                    </td>
                    <td>{formatDate(user.updatedAt)}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          className={styles.textButton}
                          onClick={() => setSelectedUserId(user.id)}
                          type="button"
                        >
                          Manage
                        </button>
                        <button
                          className={styles.textButton}
                          onClick={() =>
                            setDeletingUser({
                              id: user.id,
                              name: `${user.firstName} ${user.lastName}`,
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
        {result && result.totalPages > 1 && (
          <div className={styles.pagination}>
            <button
              className={styles.secondaryButton}
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              type="button"
            >
              Previous
            </button>
            <span>Page {page} of {result.totalPages}</span>
            <button
              className={styles.secondaryButton}
              disabled={page >= result.totalPages}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Next
            </button>
          </div>
        )}
      </section>
      {selectedUserId && (
        <ManagementModal
          onClose={() => setSelectedUserId(null)}
          onUpdated={loadUsers}
          userId={selectedUserId}
        />
      )}
      {deletingUser && (
        <DeleteUserDialog
          onClose={() => setDeletingUser(null)}
          onDeleted={async () => {
            try {
              await loadUsers();
            } catch {
              setError(
                "The user data was deleted, but the list could not be refreshed. Reload the page.",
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(new Date(value));
}
