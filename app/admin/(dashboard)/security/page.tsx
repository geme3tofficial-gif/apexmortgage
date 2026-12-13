"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

type SecurityEvent = {
  id: string;
  userId: string | null;
  eventType: string;
  ipAddress: string | null;
  ipSource: string | null;
  countryCode: string | null;
  userAgent: string | null;
  summary: string | null;
  createdAt: string;
  email: string | null;
  user: { firstName: string; lastName: string } | null;
};
type LockedUser = {
  userId: string;
  failedLoginCount: number;
  lockedAt: string | null;
  lockReason: string | null;
  lastCountryCode: string | null;
  email: string | null;
  user: { firstName: string; lastName: string } | null;
};
type SecurityResponse = {
  events: SecurityEvent[];
  lockedUsers: LockedUser[];
  nextCursor: string | null;
};

async function fetchSecurityPage(
  cursor?: string,
): Promise<SecurityResponse | null> {
  const search = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const response = await fetch(`/api/admin/security${search}`, {
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not load security activity.");
  return (await response.json()) as SecurityResponse;
}

export default function AdminSecurityPage() {
  const router = useRouter();
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [lockedUsers, setLockedUsers] = useState<LockedUser[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(
    async (cursor?: string, append = false) => {
      if (append) setIsLoadingMore(true);
      try {
        const result = await fetchSecurityPage(cursor);
        if (!result) {
          router.replace("/admin/login");
          return;
        }
        setEvents((current) =>
          append ? [...current, ...result.events] : result.events,
        );
        setLockedUsers(result.lockedUsers);
        setNextCursor(result.nextCursor);
        setError("");
      } catch {
        setError("Could not load security activity. Try again.");
      } finally {
        if (append) setIsLoadingMore(false);
      }
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    fetchSecurityPage()
      .then((result) => {
        if (!result) {
          router.replace("/admin/login");
          return;
        }
        if (active) {
          setEvents(result.events);
          setLockedUsers(result.lockedUsers);
          setNextCursor(result.nextCursor);
        }
      })
      .catch(() => {
        if (active) setError("Could not load security activity. Try again.");
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function unlock(userId: string) {
    const reason = window.prompt("Enter the reason for unlocking this account:");
    if (!reason) return;
    const response = await fetch(
      `/api/admin/users/${encodeURIComponent(userId)}/unlock`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      },
    );
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(result.error ?? "Could not unlock this user.");
      return;
    }
    setMessage("Account unlocked and the action was recorded.");
    await load();
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Access monitoring</p>
          <h1>Security activity</h1>
          <p>
            All security events in the 30-day retention window. Device details
            are client-reported; country requires trusted geo headers.
          </p>
        </div>
      </div>
      {error && (
        <p className={styles.formError} role="alert">
          {error}{" "}
          <button type="button" onClick={() => void load()}>
            Retry
          </button>
        </p>
      )}
      {message && (
        <p className={styles.successMessage} role="status">
          {message}
        </p>
      )}
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2>Locked users</h2>
            <p>Three consecutive incorrect-password attempts trigger a lock.</p>
          </div>
        </div>
        {lockedUsers.length === 0 ? (
          <p className={styles.emptyState}>No locked accounts.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Lock reason</th>
                  <th>Failed attempts</th>
                  <th>Last trusted country</th>
                  <th>Locked at</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lockedUsers.map((locked) => (
                  <tr key={locked.userId}>
                    <td>
                      <strong>
                        {locked.user
                          ? `${locked.user.firstName} ${locked.user.lastName}`
                          : "Unknown user"}
                      </strong>
                      <span>{locked.email ?? locked.userId}</span>
                    </td>
                    <td>{locked.lockReason ?? "—"}</td>
                    <td>{locked.failedLoginCount}</td>
                    <td>{formatCountry(locked.lastCountryCode)}</td>
                    <td>
                      {locked.lockedAt ? formatDate(locked.lockedAt) : "—"}
                    </td>
                    <td>
                      <button
                        className={styles.secondaryButton}
                        onClick={() => void unlock(locked.userId)}
                        type="button"
                      >
                        Unlock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2>Restriction and sign-in events</h2>
            <p>Browse all recorded events from the 30-day retention window.</p>
          </div>
        </div>
        {events.length === 0 ? (
          <p className={styles.emptyState}>No recent security events.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>User</th>
                  <th>Event</th>
                  <th>IP address</th>
                  <th>Country</th>
                  <th>Device / browser</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td>{formatDate(event.createdAt)}</td>
                    <td>{event.email ?? event.userId ?? "Unrecognized account"}</td>
                    <td>{event.eventType.replaceAll("_", " ").toLowerCase()}</td>
                    <td>
                      {event.ipAddress ?? "Unavailable"}
                      {event.ipSource ? ` (${event.ipSource})` : ""}
                    </td>
                    <td>{formatCountry(event.countryCode)}</td>
                    <td title={event.userAgent ?? undefined}>
                      {event.userAgent ?? "Unavailable"}
                    </td>
                    <td>{event.summary ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {nextCursor && (
          <div className={styles.pagination}>
            <button
              className={styles.secondaryButton}
              disabled={isLoadingMore}
              onClick={() => void load(nextCursor, true)}
              type="button"
            >
              {isLoadingMore ? "Loading..." : "Load older activity"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function formatCountry(code: string | null) {
  if (!code) return "Unavailable";
  const countryName = new Intl.DisplayNames(["en"], { type: "region" }).of(
    code,
  );
  return countryName && countryName !== code ? `${countryName} (${code})` : code;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
