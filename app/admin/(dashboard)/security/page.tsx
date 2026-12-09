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

export default function AdminSecurityPage() {
  const router = useRouter();
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [lockedUsers, setLockedUsers] = useState<LockedUser[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/security", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load security activity.");
    const result = (await response.json()) as { events: SecurityEvent[]; lockedUsers: LockedUser[] };
    setEvents(result.events);
    setLockedUsers(result.lockedUsers);
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/security", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/admin/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load security activity.");
        return (await response.json()) as { events: SecurityEvent[]; lockedUsers: LockedUser[] };
      })
      .then((result) => {
        if (active && result) {
          setEvents(result.events);
          setLockedUsers(result.lockedUsers);
        }
      })
      .catch(() => {
        if (active) setError("Could not load security activity. Try again.");
      });
    return () => { active = false; };
  }, [router]);

  async function unlock(userId: string) {
    const reason = window.prompt("Enter the reason for unlocking this account:");
    if (!reason) return;
    const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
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
        <div><p className={styles.eyebrow}>Access monitoring</p><h1>Security activity</h1><p>Sign-in activity and IP metadata are retained for 30 days.</p></div>
        <span className={styles.readOnlyNotice}>Country monitoring requires trusted geo headers</span>
      </div>
      {error && <p className={styles.formError} role="alert">{error} <button type="button" onClick={() => void load()}>Retry</button></p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Locked users</h2><p>Three consecutive failed sign-ins trigger a manual-review lock.</p></div></div>
        {lockedUsers.length === 0 ? <p className={styles.emptyState}>No locked accounts.</p> : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead><tr><th>User</th><th>Lock reason</th><th>Failed attempts</th><th>Last trusted country</th><th>Locked at</th><th /></tr></thead>
              <tbody>{lockedUsers.map((locked) => (
                <tr key={locked.userId}>
                  <td><strong>{locked.user ? `${locked.user.firstName} ${locked.user.lastName}` : "Unknown user"}</strong><span>{locked.email ?? locked.userId}</span></td>
                  <td>{locked.lockReason ?? "—"}</td>
                  <td>{locked.failedLoginCount}</td>
                  <td>{locked.lastCountryCode ?? "Not configured"}</td>
                  <td>{locked.lockedAt ? formatDate(locked.lockedAt) : "—"}</td>
                  <td><button className={styles.secondaryButton} onClick={() => void unlock(locked.userId)} type="button">Unlock</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Recent sign-in activity</h2><p>Latest 200 events within the 30-day retention window.</p></div></div>
        {events.length === 0 ? <p className={styles.emptyState}>No recent security events.</p> : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead><tr><th>Time</th><th>User</th><th>Event</th><th>IP address</th><th>Country</th><th>Details</th></tr></thead>
              <tbody>{events.map((event) => (
                <tr key={event.id}>
                  <td>{formatDate(event.createdAt)}</td>
                  <td>{event.email ?? event.userId ?? "Unrecognized account"}</td>
                  <td>{event.eventType.replaceAll("_", " ").toLowerCase()}</td>
                  <td>{event.ipAddress ?? "Unavailable"}{event.ipSource ? ` (${event.ipSource})` : ""}</td>
                  <td>{event.countryCode ?? "Unavailable"}</td>
                  <td>{event.summary ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
