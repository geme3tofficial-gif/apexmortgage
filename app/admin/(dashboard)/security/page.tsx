"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

type SecurityEvent = {
  id: string;
  userId: string | null;
  actorUserId: string | null;
  eventType: string;
  ipAddress: string | null;
  ipSource: string | null;
  countryCode: string | null;
  userAgent: string | null;
  summary: string | null;
  createdAt: string;
  email: string | null;
  actorEmail: string | null;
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
type UserSecurityAction = "block" | "unlock" | "revoke-sessions";
const maxDeleteCount = 500;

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
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(
    new Set(),
  );
  const [actingUserId, setActingUserId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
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

  const selectableEvents = events.filter(
    (event) => event.eventType !== "SECURITY_EVENTS_DELETED",
  );
  const allVisibleSelected =
    selectableEvents.length > 0 &&
    selectableEvents.every((event) => selectedEventIds.has(event.id));
  const lockedUserIds = new Set(lockedUsers.map((user) => user.userId));

  function toggleEventSelection(eventId: string) {
    if (
      !selectedEventIds.has(eventId) &&
      selectedEventIds.size >= maxDeleteCount
    ) {
      setError(`Select no more than ${maxDeleteCount} events at a time.`);
      return;
    }

    setSelectedEventIds((current) => {
      const next = new Set(current);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  function toggleAllVisibleEvents() {
    if (allVisibleSelected) {
      setSelectedEventIds((current) => {
        const next = new Set(current);
        selectableEvents.forEach((event) => next.delete(event.id));
        return next;
      });
      return;
    }

    const newSelections = selectableEvents.filter(
      (event) => !selectedEventIds.has(event.id),
    );
    if (selectedEventIds.size + newSelections.length > maxDeleteCount) {
      setError(`Select no more than ${maxDeleteCount} events at a time.`);
      return;
    }
    setSelectedEventIds((current) => {
      const next = new Set(current);
      newSelections.forEach((event) => next.add(event.id));
      return next;
    });
  }

  async function runUserAction(
    userId: string,
    action: UserSecurityAction,
  ) {
    const prompts: Record<UserSecurityAction, string> = {
      block: "Enter the reason for blocking customer sign-in:",
      unlock: "Enter the reason for unlocking customer sign-in:",
      "revoke-sessions": "Enter the reason for revoking all customer sessions:",
    };
    const reason = window.prompt(prompts[action]);
    if (!reason) return;
    const confirmations: Record<UserSecurityAction, string> = {
      block: "Block this customer from signing in?",
      unlock: "Unblock this customer's sign-in?",
      "revoke-sessions":
        "Revoke this customer's refresh sessions? Existing access tokens may remain valid until they expire.",
    };
    if (!window.confirm(confirmations[action])) return;

    setError("");
    setActingUserId(userId);
    try {
      const endpoint =
        action === "unlock"
          ? "unlock"
          : action === "block"
            ? "block"
            : "revoke-sessions";
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}/${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Could not apply the account action.");
        return;
      }
      const messages: Record<UserSecurityAction, string> = {
        block: "Sign-in blocked and recorded in the audit log.",
        unlock: "Sign-in unlocked and recorded in the audit log.",
        "revoke-sessions":
          "Refresh sessions revoked and recorded. Existing access tokens expire on their normal schedule.",
      };
      setMessage(messages[action]);
      await load();
    } catch {
      setError("Could not apply the account action. Try again.");
    } finally {
      setActingUserId(null);
    }
  }

  async function deleteSelectedEvents() {
    if (selectedEventIds.size === 0 || isDeleting) return;
    const reason = window.prompt(
      "Enter the reason for deleting the selected security events:",
    );
    if (!reason) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedEventIds.size} security event(s)? A deletion audit event will be retained.`,
      )
    ) {
      return;
    }

    setError("");
    setIsDeleting(true);
    try {
      const response = await fetch("/api/admin/security", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventIds: [...selectedEventIds],
          reason,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        deletedCount?: number;
      };
      if (!response.ok) {
        setError(result.error ?? "Could not delete the selected events.");
        return;
      }
      setSelectedEventIds(new Set());
      setMessage(
        `${result.deletedCount ?? 0} event(s) deleted. The deletion was recorded.`,
      );
      await load();
    } catch {
      setError("Could not delete the selected events. Try again.");
    } finally {
      setIsDeleting(false);
    }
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
                      <div className={`${styles.rowActions} ${styles.securityActions}`}>
                        <button
                          className={styles.secondaryButton}
                          disabled={actingUserId === locked.userId}
                          onClick={() =>
                            void runUserAction(locked.userId, "unlock")
                          }
                          type="button"
                        >
                          Unlock
                        </button>
                        <button
                          className={styles.secondaryButton}
                          disabled={actingUserId === locked.userId}
                          onClick={() =>
                            void runUserAction(
                              locked.userId,
                              "revoke-sessions",
                            )
                          }
                          type="button"
                        >
                          Revoke sessions
                        </button>
                        <Link
                          className={styles.textLink}
                          href={`/admin/users/${encodeURIComponent(locked.userId)}`}
                        >
                          Manage account
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className={styles.panel}>
        <div className={`${styles.panelHeading} ${styles.securityPanelHeading}`}>
          <div>
            <h2>Restriction and sign-in events</h2>
            <p>Browse all recorded events from the 30-day retention window.</p>
          </div>
          <div className={`${styles.rowActions} ${styles.securityActions}`}>
            <button
              className={styles.secondaryButton}
              disabled={selectableEvents.length === 0}
              onClick={toggleAllVisibleEvents}
              type="button"
            >
              {allVisibleSelected ? "Clear loaded selection" : "Select loaded"}
            </button>
            <button
              className={styles.dangerButton}
              disabled={selectedEventIds.size === 0 || isDeleting}
              onClick={() => void deleteSelectedEvents()}
              type="button"
            >
              {isDeleting
                ? "Deleting..."
                : `Delete selected (${selectedEventIds.size})`}
            </button>
          </div>
        </div>
        {events.length === 0 ? (
          <p className={styles.emptyState}>No recent security events.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>
                    <input
                      aria-label="Select all loaded security events"
                      checked={allVisibleSelected}
                      disabled={selectableEvents.length === 0}
                      onChange={toggleAllVisibleEvents}
                      type="checkbox"
                    />
                  </th>
                  <th>Time</th>
                  <th>User</th>
                  <th>Event</th>
                  <th>IP address</th>
                  <th>Country</th>
                  <th>Device / browser</th>
                  <th>Details</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const userId = event.userId;
                  return (
                    <tr key={event.id}>
                    <td>
                      <input
                        aria-label={`Select security event ${event.id}`}
                        checked={selectedEventIds.has(event.id)}
                        disabled={
                          event.eventType === "SECURITY_EVENTS_DELETED"
                        }
                        onChange={() => toggleEventSelection(event.id)}
                        type="checkbox"
                      />
                    </td>
                    <td>{formatDate(event.createdAt)}</td>
                    <td>
                      {event.email ??
                        userId ??
                        (event.actorEmail
                          ? `Admin: ${event.actorEmail}`
                          : event.actorUserId
                            ? "Administrator action"
                            : "Unrecognized account")}
                    </td>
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
                    <td>
                      {userId ? (
                        <div className={styles.rowActions}>
                          {lockedUserIds.has(userId) ? (
                            <button
                              className={styles.secondaryButton}
                              disabled={actingUserId === userId}
                              onClick={() =>
                                void runUserAction(userId, "unlock")
                              }
                              type="button"
                            >
                              Unblock
                            </button>
                          ) : (
                            <button
                              className={styles.secondaryButton}
                              disabled={actingUserId === userId}
                              onClick={() =>
                                void runUserAction(userId, "block")
                              }
                              type="button"
                            >
                              Block sign-in
                            </button>
                          )}
                          <button
                            className={styles.secondaryButton}
                            disabled={actingUserId === userId}
                            onClick={() =>
                              void runUserAction(userId, "revoke-sessions")
                            }
                            type="button"
                          >
                            Revoke
                          </button>
                          <Link
                            className={styles.textLink}
                            href={`/admin/users/${encodeURIComponent(userId)}`}
                          >
                            Manage
                          </Link>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    </tr>
                  );
                })}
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
