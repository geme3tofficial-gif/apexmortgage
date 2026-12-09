"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import DashboardModal from "./dashboard-modal";
import SupportPanel from "./support-panel";
import styles from "./dashboard.module.css";

type Account = {
  id: string;
  accountType: string;
  currency: string;
  status: string;
  transferAccess: boolean;
  isDemo: boolean;
};

type Recipient = {
  id: string;
  accountHolderName: string;
  country: string;
  accountNumberLastFour: string;
  accountType: string;
};

type DashboardSummary = {
  user: { firstName: string; lastName: string };
  demoActionsEnabled: boolean;
  accounts: Account[];
};

const navigation = [
  { href: "/dashboard", label: "Overview", section: "My account" },
  { href: "/dashboard/transactions", label: "Transactions" },
  { href: "/dashboard/recipients", label: "Recipients" },
  { href: "/dashboard/cards", label: "Cards" },
  { href: "/dashboard/loans", label: "Apply for a loan", section: "Services" },
  { href: "/dashboard/support", label: "Support" },
  { href: "/dashboard/settings", label: "Settings", section: "Security" },
  {
    href: "/dashboard/two-factor-authentication",
    label: "Two-factor authentication",
  },
];

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [modal, setModal] = useState<"funding" | "transfer" | "support" | null>(null);
  const [profileMenuPath, setProfileMenuPath] = useState<string | null>(null);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [modalError, setModalError] = useState("");
  const menuOpen = profileMenuPath === pathname;
  const mobileNavOpen = mobileNavPath === pathname;

  const loadSummary = useCallback(async () => {
    const response = await fetch("/api/account/dashboard", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load your account details.");
    setSummary((await response.json()) as DashboardSummary);
  }, [router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadSummary().catch(() => {
        if (active) setError("Could not load your account details. Refresh and try again.");
      });
    };
    refresh();
    return () => {
      active = false;
    };
  }, [loadSummary]);

  useEffect(() => {
    if (modal !== "transfer") return;
    let active = true;

    fetch("/api/account/recipients", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }
        if (!response.ok) throw new Error("Could not load your recipients.");
        return (await response.json()) as { recipients: Recipient[] };
      })
      .then((result) => {
        if (active && result) setRecipients(result.recipients);
      })
      .catch(() => {
        if (active) setModalError("Could not load recipients. Close the dialog and try again.");
      });

    return () => {
      active = false;
    };
  }, [modal, router]);

  function openModal(kind: "funding" | "transfer" | "support") {
    setModalError("");
    setModal(kind);
  }

  async function submitDemoAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal) return;

    const formData = new FormData(event.currentTarget);
    const isFunding = modal === "funding";
    const body = isFunding
      ? {
          accountId: formData.get("accountId"),
          amount: formData.get("amount"),
          method: formData.get("method"),
        }
      : {
          transferType: "external",
          sourceAccountId: formData.get("sourceAccountId"),
          recipientId: formData.get("recipientId"),
          rail: formData.get("rail"),
          amount: formData.get("amount"),
          description: formData.get("description"),
        };

    setBusy(true);
    setModalError("");

    try {
      const response = await fetch(
        isFunding ? "/api/account/funding" : "/api/account/transfers",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "The demo action could not be completed.");
      }

      setModal(null);
      setMessage(
        isFunding
          ? "Demo funding was recorded. No real money or cryptocurrency moved."
          : "The simulated transfer was recorded. No real money was sent.",
      );
      window.dispatchEvent(new Event("dashboard:refresh"));
      await loadSummary();
    } catch (actionError) {
      setModalError(
        actionError instanceof Error
          ? actionError.message
          : "The demo action could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      setError("Could not sign out. Please try again.");
      setProfileMenuPath(null);
      return;
    }
    router.replace("/login");
  }

  const activeAccounts =
    summary?.accounts.filter(
      (account) =>
        account.isDemo &&
        account.transferAccess &&
        account.status === "ACTIVE",
    ) ?? [];
  const initials = summary
    ? `${summary.user.firstName.slice(0, 1)}${summary.user.lastName.slice(0, 1)}`.toUpperCase()
    : "A";

  return (
    <div className={styles.dashboardShell}>
      {mobileNavOpen && (
        <button
          aria-label="Close navigation"
          className={styles.sidebarBackdrop}
          onClick={() => setMobileNavPath(null)}
          type="button"
        />
      )}
      <aside
        aria-label="Dashboard navigation"
        className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ""}`}
      >
        <Link className={styles.sidebarBrand} href="/">
          <span aria-hidden="true" className={styles.brandMark}>A</span>
          <span>Apex <strong>Mortgage</strong></span>
        </Link>
        <p className={styles.sidebarSection}>My account</p>
        <nav className={styles.sidebarNav}>
          {navigation.map((item) => (
            <div key={item.href}>
              {item.section && item.section !== "My account" && (
                <p className={styles.sidebarSection}>{item.section}</p>
              )}
              <Link
                aria-current={pathname === item.href ? "page" : undefined}
                className={`${styles.navLink} ${pathname === item.href ? styles.navLinkActive : ""}`}
                href={item.href}
                onClick={() => setMobileNavPath(null)}
              >
                <span aria-hidden="true" className={styles.navDot} />
                {item.label}
              </Link>
            </div>
          ))}
        </nav>
        <div className={styles.sidebarActions}>
          <button onClick={() => openModal("transfer")} type="button">
            Send money
          </button>
          <button onClick={() => openModal("funding")} type="button">
            Add money
          </button>
        </div>
        <p className={styles.sidebarFootnote}>
          Demo actions only record simulated ledger activity.
        </p>
      </aside>

      <div className={styles.dashboardWorkspace}>
        <header className={styles.topbar}>
          <button
            aria-expanded={mobileNavOpen}
            aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
            className={styles.mobileMenuButton}
            onClick={() => setMobileNavPath(mobileNavOpen ? null : pathname)}
            type="button"
          >
            <span />
            <span />
            <span />
          </button>
          <div className={styles.topbarTitle}>
            <span>Personal banking</span>
            <strong>{navigation.find((item) => item.href === pathname)?.label ?? "Dashboard"}</strong>
          </div>
          <div className={styles.topbarActions}>
            <button
              className={styles.helpButton}
              onClick={() => openModal("support")}
              type="button"
            >
              Help
            </button>
            <div className={styles.profileMenuWrap}>
              <button
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={menuOpen ? "Close profile menu" : "Open profile menu"}
                className={styles.profileToggle}
                onClick={() => setProfileMenuPath(menuOpen ? null : pathname)}
                type="button"
              >
                <span className={styles.profileAvatar}>{initials}</span>
                <span className={styles.profileChevron} aria-hidden="true">⌄</span>
              </button>
              {menuOpen && (
                <div className={styles.profileMenu} role="menu">
                  <Link
                    href="/dashboard/settings"
                    onClick={() => setProfileMenuPath(null)}
                    role="menuitem"
                  >
                    Account settings
                  </Link>
                  <Link
                    href="/dashboard/two-factor-authentication"
                    onClick={() => setProfileMenuPath(null)}
                    role="menuitem"
                  >
                    Security
                  </Link>
                  <button onClick={() => void signOut()} role="menuitem" type="button">
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className={styles.dashboardContent}>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          {message && (
            <p className={styles.success} role="status">
              {message}
              <button
                aria-label="Dismiss message"
                className={styles.dismissMessage}
                onClick={() => setMessage("")}
                type="button"
              >
                ×
              </button>
            </p>
          )}
          {children}
        </div>
      </div>

      {modal && (
        <DashboardModal
          onClose={() => {
            setModal(null);
            setModalError("");
          }}
          title={
            modal === "funding"
              ? "Add money"
              : modal === "transfer"
                ? "Send money"
                : "Support"
          }
        >
          {modal === "support" ? (
            <SupportPanel />
          ) : (
            <form className={styles.modalForm} onSubmit={(event) => void submitDemoAction(event)}>
              <p className={styles.demoNotice}>
                Development simulation only. This will not move real funds.
              </p>
              {modal === "funding" ? (
                <>
                  <label className={styles.field}>
                    <span>Deposit to</span>
                    <select name="accountId" required>
                      <option value="">Select an account</option>
                      {activeAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.accountType.toLowerCase()} · {account.currency}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className={styles.choiceFieldset}>
                    <legend>Funding method</legend>
                    <label>
                      <input disabled type="radio" value="bank_account" />
                      <span>Bank account (unavailable)</span>
                    </label>
                    <label>
                      <input defaultChecked name="method" type="radio" value="cryptocurrency" />
                      <span>Simulated cryptocurrency deposit</span>
                    </label>
                  </fieldset>
                  <label className={styles.field}>
                    <span>Amount</span>
                    <input
                      max="10000"
                      min="0.01"
                      name="amount"
                      placeholder="0.00"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className={styles.field}>
                    <span>Send from</span>
                    <select name="sourceAccountId" required>
                      <option value="">Select an account</option>
                      {activeAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.accountType.toLowerCase()} · {account.currency}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Recipient</span>
                    <select name="recipientId" required>
                      <option value="">Select a recipient</option>
                      {recipients.map((recipient) => (
                        <option key={recipient.id} value={recipient.id}>
                          {recipient.accountHolderName} ···· {recipient.accountNumberLastFour}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Transfer method</span>
                    <select defaultValue="ach" name="rail" required>
                      <option value="ach">ACH</option>
                      <option value="wire">Wire</option>
                      <option value="swift">SWIFT</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Amount</span>
                    <input
                      max="10000"
                      min="0.01"
                      name="amount"
                      placeholder="0.00"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>Transaction description</span>
                    <input maxLength={255} name="description" placeholder="Optional" />
                  </label>
                  {recipients.length === 0 && (
                    <p className={styles.inlineNotice}>
                      Add a recipient before sending money.{" "}
                      <Link href="/dashboard/recipients" onClick={() => setModal(null)}>
                        Manage recipients
                      </Link>
                    </p>
                  )}
                </>
              )}
              {modalError && <p className={styles.alert} role="alert">{modalError}</p>}
              <div className={styles.modalActions}>
                <button
                  className={styles.buttonSecondary}
                  onClick={() => setModal(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className={styles.buttonPrimary}
                  disabled={
                    busy ||
                    !summary?.demoActionsEnabled ||
                    activeAccounts.length === 0 ||
                    (modal === "transfer" && recipients.length === 0)
                  }
                  type="submit"
                >
                  {busy ? "Processing..." : "Continue"}
                </button>
              </div>
            </form>
          )}
        </DashboardModal>
      )}
    </div>
  );
}
