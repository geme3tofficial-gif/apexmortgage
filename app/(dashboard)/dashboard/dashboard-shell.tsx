"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import DashboardModal from "./dashboard-modal";
import DashboardIcon, { type DashboardIconName } from "./dashboard-icon";
import { ListingSkeleton } from "./dashboard-skeleton";
import SupportPanel from "./support-panel";
import styles from "./dashboard.module.css";

type Account = {
  id: string;
  accountNumberLastFour: string;
  accountType: string;
  currency: string;
  status: string;
  verificationStatus: string;
  transferAccess: boolean;
  transferSuspended: boolean;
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

type ModalKind = "funding" | "transfer" | "support";
type NavigationItem =
  | {
      kind: "link";
      href: string;
      label: string;
      icon: DashboardIconName;
      section?: string;
    }
  | {
      kind: "action";
      modal: "funding" | "transfer";
      label: string;
      icon: DashboardIconName;
      section?: string;
    };

const navigation: NavigationItem[] = [
  { kind: "link", href: "/dashboard", label: "Overview", section: "My account", icon: "overview" },
  { kind: "link", href: "/dashboard/accounts", label: "Accounts", icon: "accounts" },
  { kind: "link", href: "/dashboard/transactions", label: "Transactions", icon: "transactions" },
  { kind: "link", href: "/dashboard/recipients", label: "Recipients", icon: "recipients" },
  { kind: "link", href: "/dashboard/cards", label: "Cards", icon: "cards" },
  { kind: "action", modal: "transfer", label: "Send money", section: "Transfer", icon: "send" },
  { kind: "action", modal: "funding", label: "Add money", icon: "add" },
  { kind: "link", href: "/dashboard/support", label: "Support", icon: "support" },
  { kind: "link", href: "/dashboard/loans", label: "Apply for a loan", section: "Others", icon: "loan" },
  { kind: "link", href: "/dashboard/settings", label: "Settings", icon: "settings" },
  {
    kind: "link",
    href: "/dashboard/two-factor-authentication",
    label: "Two-factor authentication",
    icon: "security",
  },
];

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [recipientBusy, setRecipientBusy] = useState(false);
  const [recipientId, setRecipientId] = useState("");
  const [recipientNotice, setRecipientNotice] = useState("");
  const [recipientDraft, setRecipientDraft] = useState({
    accountHolderName: "",
    country: "",
    routingNumber: "",
    accountNumber: "",
    accountType: "",
  });
  const recipientCountryRef = useRef<HTMLSelectElement>(null);
  const recipientSelectRef = useRef<HTMLSelectElement>(null);
  const transferMethodRef = useRef<HTMLSelectElement>(null);
  const [modal, setModal] = useState<"funding" | "transfer" | "support" | null>(null);
  const [profileMenuPath, setProfileMenuPath] = useState<string | null>(null);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [transferSuspensionNotice, setTransferSuspensionNotice] = useState(false);
  const [modalError, setModalError] = useState("");
  const menuOpen = profileMenuPath === pathname;
  const mobileNavOpen = mobileNavPath === pathname;

  const loadSummary = useCallback(async () => {
    const response = await fetch("/api/account/dashboard", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as
        | { code?: string; error?: string }
        | null;
      if (result?.code === "MFA_REQUIRED") {
        router.replace("/mfa");
        return;
      }
      if (result?.code === "PROFILE_NOT_FOUND") {
        router.replace("/login?confirmation=profile_missing");
        return;
      }
      throw new Error(
        result?.error ??
          `Could not load your account details (HTTP ${response.status}).`,
      );
    }
    setSummary((await response.json()) as DashboardSummary);
  }, [router]);

  const openModal = useCallback(
    (kind: "funding" | "transfer" | "support") => {
      setModalError("");
      setAddingRecipient(false);
      setRecipientNotice("");
      setRecipientId("");
      setRecipientDraft({
        accountHolderName: "",
        country: "",
        routingNumber: "",
        accountNumber: "",
        accountType: "",
      });
      const hasSuspendedAccount = Boolean(
        kind === "transfer" &&
          summary?.accounts.some((account) => account.transferSuspended),
      );
      setTransferSuspensionNotice(hasSuspendedAccount);
      if (
        kind === "transfer" &&
        summary &&
        !summary.accounts.some(
          (account) =>
            account.verificationStatus === "VERIFIED" &&
            account.isDemo &&
            account.transferAccess &&
            account.status === "ACTIVE" &&
            !account.transferSuspended,
        ) &&
        hasSuspendedAccount
      ) {
        return;
      }
      setRecipientsLoading(kind === "transfer");
      setModal(kind);
    },
    [summary],
  );

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadSummary().catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load your account details. Refresh and try again.",
          );
        }
      });
    };
    refresh();
    return () => {
      active = false;
    };
  }, [loadSummary]);

  useEffect(() => {
    let active = true;
    const loadProfileImage = async () => {
      try {
        const response = await fetch("/api/account/settings/profile-image", {
          cache: "no-store",
        });
        if (!response.ok) {
          if (active) setProfileImageUrl(null);
          return;
        }

        const result = (await response.json()) as {
          imageUrl?: string | null;
        };
        if (active) setProfileImageUrl(result.imageUrl ?? null);
      } catch {
        if (active) setProfileImageUrl(null);
      }
    };

    const handleProfileImageUpdate = () => {
      void loadProfileImage();
    };
    void loadProfileImage();
    window.addEventListener("dashboard:profile-image-updated", handleProfileImageUpdate);
    return () => {
      active = false;
      window.removeEventListener(
        "dashboard:profile-image-updated",
        handleProfileImageUpdate,
      );
    };
  }, []);

  useEffect(() => {
    function handleOpenModal(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const kind = event.detail as ModalKind;
      if (kind === "funding" || kind === "transfer" || kind === "support") {
        openModal(kind);
      }
    }

    window.addEventListener("dashboard:open-modal", handleOpenModal);
    return () => window.removeEventListener("dashboard:open-modal", handleOpenModal);
  }, [openModal]);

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
      })
      .finally(() => {
        if (active) setRecipientsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [modal, router]);

  useEffect(() => {
    if (addingRecipient) recipientCountryRef.current?.focus();
  }, [addingRecipient]);

  async function saveTransferRecipient() {
    setRecipientBusy(true);
    setModalError("");
    setRecipientNotice("");

    try {
      const response = await fetch("/api/account/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipientDraft),
      });
      const result = (await response.json()) as {
        error?: string;
        recipient?: Recipient;
      };
      const savedRecipient = result.recipient;
      if (!response.ok || !savedRecipient) {
        throw new Error(result.error ?? "Could not add this recipient.");
      }

      setRecipients((current) => [
        savedRecipient,
        ...current.filter((recipient) => recipient.id !== savedRecipient.id),
      ]);
      setRecipientId(savedRecipient.id);
      setRecipientDraft({
        accountHolderName: "",
        country: "",
        routingNumber: "",
        accountNumber: "",
        accountType: "",
      });
      setAddingRecipient(false);
      setRecipientNotice("Recipient added and selected.");
      requestAnimationFrame(() => transferMethodRef.current?.focus());
    } catch (actionError) {
      setModalError(
        actionError instanceof Error
          ? actionError.message
          : "Could not add this recipient.",
      );
    } finally {
      setRecipientBusy(false);
    }
  }

  async function submitDemoAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal) return;
    if (addingRecipient) {
      setModalError("Save or cancel the recipient before continuing.");
      return;
    }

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
      const result = (await response.json()) as { error?: string; code?: string };
      if (!response.ok) {
        if (result.code === "TRANSFER_SUSPENDED") {
          setModal(null);
          setTransferSuspensionNotice(true);
          return;
        }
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
        account.verificationStatus === "VERIFIED" &&
        account.isDemo &&
        account.transferAccess &&
        account.status === "ACTIVE" &&
        !account.transferSuspended,
    ) ?? [];
  const transferAccounts =
    summary?.accounts.filter(
      (account) =>
        account.isDemo &&
        account.status === "ACTIVE" &&
        account.verificationStatus === "VERIFIED" &&
        (account.transferAccess || account.transferSuspended),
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
          <Image
            alt=""
            className={styles.brandEmblem}
            height={30}
            src="/images/surecrest-emblem.png"
            width={52}
          />
          <span>Surecrest <strong>Bank</strong></span>
        </Link>
        <p className={styles.sidebarSection}>My account</p>
        <nav className={styles.sidebarNav}>
          {navigation.map((item) => (
            <div key={item.kind === "link" ? item.href : item.modal}>
              {item.section && item.section !== "My account" && (
                <p className={styles.sidebarSection}>{item.section}</p>
              )}
              {item.kind === "link" ? (
                <Link
                  aria-current={pathname === item.href ? "page" : undefined}
                  className={`${styles.navLink} ${pathname === item.href ? styles.navLinkActive : ""}`}
                  href={item.href}
                  onClick={() => setMobileNavPath(null)}
                >
                  <span className={styles.navIcon}>
                    <DashboardIcon name={item.icon} />
                  </span>
                  {item.label}
                </Link>
              ) : (
                <button
                  className={styles.navLink}
                  onClick={() => {
                    setMobileNavPath(null);
                    openModal(item.modal);
                  }}
                  type="button"
                >
                  <span className={styles.navIcon}>
                    <DashboardIcon name={item.icon} />
                  </span>
                  {item.label}
                </button>
              )}
            </div>
          ))}
        </nav>
        <div className={styles.sidebarFooter}>
          <p className={styles.sidebarFootnote}>
            Demo actions only record simulated ledger activity.
          </p>
          <button
            className={styles.sidebarLogout}
            onClick={() => void signOut()}
            type="button"
          >
            <DashboardIcon name="logout" />
            Sign out
          </button>
        </div>
      </aside>

      <div className={styles.dashboardWorkspace}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeading}>
            <Link aria-label="Surecrest Bank home" className={styles.topbarBrand} href="/">
              <Image
                alt=""
                className={styles.topbarBrandEmblem}
                height={28}
                src="/images/surecrest-emblem.png"
                width={46}
              />
            </Link>
          </div>
          <div className={styles.topbarTitle}>
            <span>Personal banking</span>
            <strong>
              {navigation.find((item) => item.kind === "link" && item.href === pathname)?.label ?? "Dashboard"}
            </strong>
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
                <span className={styles.profileAvatar}>
                  {profileImageUrl ? (
                    <Image
                      alt={`${summary?.user.firstName ?? "User"}'s profile picture`}
                      className={styles.profileAvatarImage}
                      height={36}
                      src={profileImageUrl}
                      unoptimized
                      width={36}
                    />
                  ) : (
                    initials
                  )}
                </span>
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
          </div>
        </header>

        <div className={styles.dashboardContent}>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          {transferSuspensionNotice && (
            <p className={styles.transferSuspensionBanner} role="alert">
              Your account has been temporarily suspended due to our money transfer policy.
              {" "}Please{" "}
              <Link href="/dashboard/suspension-appeal">contact an administrator</Link>.
              <button
                aria-label="Dismiss suspension notice"
                className={styles.dismissMessage}
                onClick={() => setTransferSuspensionNotice(false)}
                type="button"
              >
                ×
              </button>
            </p>
          )}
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
                {summary?.demoActionsEnabled
                  ? "Development simulation only. This will not move real funds."
                  : "Transfers are disabled here. This app does not move real money."}
              </p>
              {modal === "funding" ? (
                <>
                  <label className={styles.field}>
                    <span>Deposit to</span>
                    <select name="accountId" required>
                      <option value="">Select an account</option>
                      {transferAccounts.map((account) => (
                        <option
                          disabled={account.transferSuspended}
                          key={account.id}
                          value={account.id}
                        >
                          {account.accountType.toLowerCase()} · {account.currency}
                          {account.transferSuspended ? " · temporarily suspended" : ""}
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
                      {(summary?.accounts ?? []).map((account) => {
                        const unavailableReason = getTransferUnavailableReason(
                          account,
                          summary?.demoActionsEnabled ?? false,
                        );
                        return (
                          <option
                            disabled={Boolean(unavailableReason)}
                            key={account.id}
                            value={account.id}
                          >
                            {account.accountType.toLowerCase()} · {account.currency}
                            {" · "}•••• {account.accountNumberLastFour}
                            {unavailableReason ? ` · ${unavailableReason}` : ""}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  {!summary?.demoActionsEnabled && (
                    <p className={styles.inlineNotice}>
                      Real-money transfers are not available here. This form only
                      supports eligible development simulations.
                    </p>
                  )}
                  <div className={styles.recipientSelectRow}>
                    <label className={styles.field}>
                      <span>Recipient</span>
                      {recipientsLoading ? (
                        <ListingSkeleton
                          label="recipients"
                          rows={1}
                          showBrandLoader={false}
                        />
                      ) : (
                        <select
                          name="recipientId"
                          onChange={(event) => setRecipientId(event.target.value)}
                          ref={recipientSelectRef}
                          required
                          value={recipientId}
                        >
                          <option value="">Select a recipient</option>
                          {recipients.map((recipient) => (
                            <option key={recipient.id} value={recipient.id}>
                              {recipient.accountHolderName} •••• {recipient.accountNumberLastFour}
                            </option>
                          ))}
                        </select>
                      )}
                    </label>
                    <button
                      className={styles.buttonSecondary}
                      disabled={recipientsLoading}
                      onClick={() => {
                        setModalError("");
                        setRecipientNotice("");
                        setAddingRecipient(true);
                      }}
                      type="button"
                    >
                      Add recipient
                    </button>
                  </div>
                  {addingRecipient && (
                    <section
                      aria-label="Add recipient"
                      className={styles.recipientEditor}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          event.target instanceof HTMLInputElement
                        ) {
                          event.preventDefault();
                          void saveTransferRecipient();
                        }
                      }}
                    >
                      <label className={styles.field}>
                        <span>Country</span>
                        <select
                          onChange={(event) =>
                            setRecipientDraft((draft) => ({
                              ...draft,
                              country: event.target.value,
                            }))
                          }
                          ref={recipientCountryRef}
                          required
                          value={recipientDraft.country}
                        >
                          <option value="">Select a country</option>
                          <option>Canada</option>
                          <option>United States</option>
                          <option>United Kingdom</option>
                          <option>Germany</option>
                          <option>France</option>
                          <option>Australia</option>
                          <option>Other</option>
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span>First name of account holder</span>
                        <input
                          autoComplete="off"
                          maxLength={150}
                          onChange={(event) =>
                            setRecipientDraft((draft) => ({
                              ...draft,
                              accountHolderName: event.target.value,
                            }))
                          }
                          required
                          value={recipientDraft.accountHolderName}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Routing number</span>
                        <input
                          autoComplete="off"
                          maxLength={34}
                          minLength={4}
                          onChange={(event) =>
                            setRecipientDraft((draft) => ({
                              ...draft,
                              routingNumber: event.target.value,
                            }))
                          }
                          required
                          value={recipientDraft.routingNumber}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Account number</span>
                        <input
                          autoComplete="off"
                          maxLength={34}
                          minLength={4}
                          onChange={(event) =>
                            setRecipientDraft((draft) => ({
                              ...draft,
                              accountNumber: event.target.value,
                            }))
                          }
                          required
                          value={recipientDraft.accountNumber}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Account type</span>
                        <select
                          onChange={(event) =>
                            setRecipientDraft((draft) => ({
                              ...draft,
                              accountType: event.target.value,
                            }))
                          }
                          required
                          value={recipientDraft.accountType}
                        >
                          <option value="">Select account type</option>
                          <option value="checking">Checking</option>
                          <option value="savings">Savings</option>
                          <option value="current">Current</option>
                        </select>
                      </label>
                      <div className={styles.modalActions}>
                        <button
                          className={styles.buttonSecondary}
                          disabled={recipientBusy}
                          onClick={() => {
                            setAddingRecipient(false);
                            requestAnimationFrame(() =>
                              recipientSelectRef.current?.focus(),
                            );
                          }}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className={styles.buttonPrimary}
                          disabled={recipientBusy}
                          onClick={() => void saveTransferRecipient()}
                          type="button"
                        >
                          {recipientBusy ? "Saving..." : "Save recipient"}
                        </button>
                      </div>
                    </section>
                  )}
                  {recipientNotice && (
                    <p className={styles.success} role="status">
                      {recipientNotice}
                    </p>
                  )}
                  <label className={styles.field}>
                    <span>Transfer method</span>
                    <select
                      defaultValue="ach"
                      name="rail"
                      ref={transferMethodRef}
                      required
                    >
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
                  {!recipientsLoading && !modalError && recipients.length === 0 && (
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
                    recipientsLoading ||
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

function getTransferUnavailableReason(
  account: Account,
  demoActionsEnabled: boolean,
) {
  if (account.status !== "ACTIVE") return account.status.toLowerCase();
  if (account.transferSuspended) return "temporarily suspended";
  if (account.verificationStatus !== "VERIFIED") return "pending verification";
  if (!account.isDemo) return "production transfers unavailable";
  if (!account.transferAccess) return "transfer access disabled";
  if (!demoActionsEnabled) return "development simulations unavailable";
  return null;
}
