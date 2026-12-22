"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type CustomerNotification = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  account: {
    accountType: string;
    currency: string;
    accountNumberLastFour: string;
  };
};

type NotificationList = {
  notifications: CustomerNotification[];
  unreadCount: number;
};

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const fetchNotifications = useCallback(async (): Promise<NotificationList | null> => {
    const response = await fetch("/api/account/notifications", {
      cache: "no-store",
    });
    if (response.status === 401) {
      router.replace("/login");
      return null;
    }

    const result = (await response.json()) as {
      error?: string;
      unreadCount?: number;
      notifications?: CustomerNotification[];
    };
    if (!response.ok) {
      throw new Error(result.error ?? "Could not load notifications.");
    }
    return {
      notifications: result.notifications ?? [],
      unreadCount: result.unreadCount ?? 0,
    };
  }, [router]);

  useEffect(() => {
    let active = true;
    fetchNotifications()
      .then((result) => {
        if (active && result) {
          setNotifications(result.notifications);
          setUnreadCount(result.unreadCount);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load notifications.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchNotifications]);

  async function markAsRead(notificationId?: string) {
    const actionId = notificationId ?? "all";
    setBusy(actionId);
    setError("");
    try {
      const response = await fetch("/api/account/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          notificationId
            ? { notificationId }
            : { markAllRead: true },
        ),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update notifications.");
      }
      window.dispatchEvent(new Event("customer-notifications-updated"));
      try {
        const refreshed = await fetchNotifications();
        if (refreshed) {
          setNotifications(refreshed.notifications);
          setUnreadCount(refreshed.unreadCount);
        }
        setError("");
      } catch {
        setError("Notification updated, but the list could not be refreshed.");
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not update notifications.",
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Your account</p>
          <h1>Notifications</h1>
          <p>Important updates about your account and balance activity.</p>
        </div>
        <button
          className={styles.buttonSecondary}
          disabled={unreadCount === 0 || busy !== ""}
          onClick={() => void markAsRead()}
          type="button"
        >
          {busy === "all" ? "Updating..." : "Mark all as read"}
        </button>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}

      <section
        aria-busy={loading}
        aria-label="Your notifications"
        className={styles.listPanel}
      >
        {loading ? (
          <ListingSkeleton label="notifications" rows={4} />
        ) : notifications.length === 0 ? (
          <p className={styles.emptyState}>You have no notifications yet.</p>
        ) : (
          <div className={styles.notificationList}>
            {notifications.map((notification) => (
              <article
                className={`${styles.notificationItem} ${
                  notification.readAt ? "" : styles.notificationUnread
                }`}
                key={notification.id}
              >
                <Image
                  alt=""
                  aria-hidden="true"
                  className={styles.notificationEmblem}
                  height={34}
                  src="/images/surecrest-emblem-white.png"
                  width={34}
                />
                <div className={styles.notificationItemHeading}>
                  <div>
                    <strong>{notification.title}</strong>
                    <small>
                      {notification.account.accountType.toLowerCase()} account ·{" "}
                      {notification.account.currency} · ending{" "}
                      {notification.account.accountNumberLastFour}
                    </small>
                  </div>
                  <time dateTime={notification.createdAt}>
                    {formatDate(notification.createdAt)}
                  </time>
                </div>
                <p>{notification.message}</p>
                <div className={styles.notificationItemActions}>
                  <Link href="/dashboard/transactions">View transaction history</Link>
                  {!notification.readAt && (
                    <button
                      className={styles.notificationMarkRead}
                      disabled={busy !== ""}
                      onClick={() => void markAsRead(notification.id)}
                      type="button"
                    >
                      {busy === notification.id ? "Updating..." : "Mark as read"}
                    </button>
                  )}
                  {notification.readAt && (
                    <span className={styles.notificationReadLabel}>Read</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
