"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { currencyMinorUnits } from "@/lib/currencies";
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
  rewardPoints: string;
};

type Recipient = {
  id: string;
  accountHolderName: string;
  accountNumberLastFour: string;
  accountType: string;
  internalAccountId: string | null;
  internalAccount: { currency: string } | null;
};

type DashboardToast = {
  kind: "error" | "success";
  message: string;
};

type DashboardSummary = {
  user: { firstName: string; lastName: string };
  transferRequestsEnabled: boolean;
  accounts: Account[];
};

type ModalKind = "transfer" | "support";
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
      modal: "transfer";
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
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [destinationValue, setDestinationValue] = useState("");
  const [recipientNotice, setRecipientNotice] = useState("");
  const [recipientAccountNumber, setRecipientAccountNumber] = useState("");
  const recipientAccountNumberRef = useRef<HTMLInputElement>(null);
  const recipientSelectRef = useRef<HTMLSelectElement>(null);
  const [modal, setModal] = useState<"transfer" | "support" | null>(null);
  const [profileMenuPath, setProfileMenuPath] = useState<string | null>(null);
  const profileMenuWrapRef = useRef<HTMLDivElement>(null);
  const profileToggleRef = useRef<HTMLButtonElement>(null);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<DashboardToast | null>(null);
  const [transferSuspensionNotice, setTransferSuspensionNotice] = useState(false);
  const [modalError, setModalError] = useState("");
  const menuOpen = profileMenuPath === pathname;
  const mobileNavOpen = mobileNavPath === pathname;
  const rewardPoints =
    summary?.accounts.reduce((total, account) => total + Number(account.rewardPoints), 0) ?? 0;

  useEffect(() => {
    if (!menuOpen) return;
    const dismissOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !profileMenuWrapRef.current?.contains(event.target)
      ) {
        setProfileMenuPath(null);
      }
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setProfileMenuPath(null);
      profileToggleRef.current?.focus();
    };
    document.addEventListener("pointerdown", dismissOnOutsidePointer);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnOutsidePointer);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => {
    const showToast = (event: Event) => {
      const detail = (event as CustomEvent<DashboardToast>).detail;
      if (
        !detail ||
        (detail.kind !== "error" && detail.kind !== "success") ||
        typeof detail.message !== "string" ||
        !detail.message.trim()
      ) {
        return;
      }
      setToast({ kind: detail.kind, message: detail.message });
    };
    window.addEventListener("dashboard:toast", showToast);
    return () => window.removeEventListener("dashboard:toast", showToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(
      () => setToast(null),
      toast.kind === "error" ? 8000 : 5500,
    );
    return () => window.clearTimeout(timeout);
  }, [toast]);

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
    (kind: "transfer" | "support") => {
      setModalError("");
      setAddingRecipient(false);
      setRecipientNotice("");
      setSourceAccountId("");
      setDestinationValue("");
      setRecipientAccountNumber("");
      const hasSuspendedAccount = Boolean(
        kind === "transfer" &&
          summary?.accounts.some((account) => account.transferSuspended),
      );
      const hasEligibleAccount = Boolean(
        kind === "transfer" &&
        summary &&
        summary.accounts.some(
          (account) =>
            account.verificationStatus === "VERIFIED" &&
            !account.isDemo &&
            account.transferAccess &&
            account.status === "ACTIVE" &&
            !account.transferSuspended,
        ),
      );
      const isSuspendedWithoutEligibleAccount =
        kind === "transfer" && hasSuspendedAccount && !hasEligibleAccount;
      setTransferSuspensionNotice(isSuspendedWithoutEligibleAccount);
      if (isSuspendedWithoutEligibleAccount) {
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
          setToast({
            kind: "error",
            message:
              loadError instanceof Error
                ? loadError.message
                : "Could not load your account details. Refresh and try again.",
          });
        }
      });
    };
    refresh();
    window.addEventListener("dashboard:refresh", refresh);
    return () => {
      active = false;
      window.removeEventListener("dashboard:refresh", refresh);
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
      if (kind === "transfer" || kind === "support") {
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
        const result = (await response.json()) as {
          error?: string;
          recipients?: Recipient[];
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not load your recipients.");
        }
        return result;
      })
      .then((result) => {
        if (active && result) setRecipients(result.recipients ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setModalError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load recipients. Close the dialog and try again.",
          );
        }
      })
      .finally(() => {
        if (active) setRecipientsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [modal, router]);

  useEffect(() => {
    if (addingRecipient) recipientAccountNumberRef.current?.focus();
  }, [addingRecipient]);

  async function saveTransferRecipient() {
    setRecipientBusy(true);
    setModalError("");
    setRecipientNotice("");

    try {
      const response = await fetch("/api/account/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountNumber: recipientAccountNumber }),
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
      setDestinationValue(`recipient:${savedRecipient.id}`);
      setRecipientAccountNumber("");
      setAddingRecipient(false);
      setRecipientNotice("Recipient added and selected.");
      requestAnimationFrame(() => recipientSelectRef.current?.focus());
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

  async function submitTransferRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (modal !== "transfer") return;
    if (addingRecipient) {
      setModalError("Save or cancel the recipient before continuing.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const destinationValue = formData.get("destination");
    const [destinationKind, destinationId] =
      typeof destinationValue === "string"
        ? destinationValue.split(":", 2)
        : ["", ""];
    const body = {
      sourceAccountId: formData.get("sourceAccountId"),
      ...(destinationKind === "account"
        ? { destinationAccountId: destinationId }
        : { recipientId: destinationKind === "recipient" ? destinationId : "" }),
      amount: formData.get("amount"),
      description: formData.get("description"),
    };

    setBusy(true);
    setModalError("");

    try {
      const response = await fetch("/api/account/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string; code?: string };
      if (!response.ok) {
        if (result.code === "TRANSFER_SUSPENDED") {
          setModal(null);
          setTransferSuspensionNotice(true);
          return;
        }
        throw new Error(result.error ?? "Could not submit the transfer request.");
      }

      setModal(null);
      setToast({
        kind: "success",
        message: "Transfer request submitted. Balances update after administrator approval.",
      });
      window.dispatchEvent(new Event("dashboard:refresh"));
    } catch (actionError) {
      setModalError(
        actionError instanceof Error
          ? actionError.message
          : "Could not submit the transfer request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      setToast({ kind: "error", message: "Could not sign out. Please try again." });
      setProfileMenuPath(null);
      return;
    }
    router.replace("/login");
  }

  const activeAccounts =
    summary?.accounts.filter(
      (account) =>
        account.verificationStatus === "VERIFIED" &&
        !account.isDemo &&
        account.transferAccess &&
        account.status === "ACTIVE" &&
        !account.transferSuspended,
    ) ?? [];
  const sourceAccount = activeAccounts.find(
    (account) => account.id === sourceAccountId,
  );
  const ownDestinationAccounts = sourceAccount
    ? activeAccounts.filter(
        (account) =>
          account.id !== sourceAccount.id &&
          account.currency === sourceAccount.currency,
      )
    : [];
  const eligibleRecipients = sourceAccount
    ? recipients.filter(
        (recipient) =>
          !recipient.internalAccount ||
          recipient.internalAccount.currency === sourceAccount.currency,
      )
    : recipients;
  const hasTransferDestination =
    ownDestinationAccounts.length > 0 || eligibleRecipients.length > 0;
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
            <div className={styles.profileMenuWrap} ref={profileMenuWrapRef}>
              <button
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={menuOpen ? "Close profile menu" : "Open profile menu"}
                className={styles.profileToggle}
                onClick={() => setProfileMenuPath(menuOpen ? null : pathname)}
                ref={profileToggleRef}
                type="button"
              >
                <span className={styles.profileAvatar}>
                  {profileImageUrl ? (
                    <Image
                      alt={`${summary?.user.firstName ?? "User"}'s profile picture`}
                      className={styles.profileAvatarImage}
                      height={40}
                      src={profileImageUrl}
                      unoptimized
                      width={40}
                    />
                  ) : (
                    initials
                  )}
                </span>
              </button>
              {menuOpen && (
                <div className={styles.profileMenu} role="menu">
                  <div className={styles.profileMenuHeader}>
                    <div
                      aria-label="Surecrest Bank Rewards"
                      className={styles.profileRewards}
                      role="group"
                    >
                      <strong>Surecrest Bank Rewards</strong>
                      <span>
                        {rewardPoints.toLocaleString("en-US", { maximumFractionDigits: 2 })} points
                      </span>
                    </div>
                    <button
                      aria-label="Close profile menu"
                      className={styles.profileMenuClose}
                      onClick={() => setProfileMenuPath(null)}
                      role="menuitem"
                      type="button"
                    >
                      ×
                    </button>
                  </div>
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
          {toast && (
            <div
              className={`${styles.dashboardToast} ${
                toast.kind === "error"
                  ? styles.dashboardToastError
                  : styles.dashboardToastSuccess
              }`}
              role={toast.kind === "error" ? "alert" : "status"}
            >
              <span>{toast.message}</span>
              <button
                aria-label="Dismiss notification"
                onClick={() => setToast(null)}
                type="button"
              >
                ×
              </button>
            </div>
          )}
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
          {children}
        </div>
      </div>

      {modal && (
        <DashboardModal
          onClose={() => {
            setModal(null);
            setModalError("");
          }}
          title={modal === "transfer" ? "Send money" : "Support"}
        >
          {modal === "support" ? (
            <SupportPanel />
          ) : (
            <form className={styles.modalForm} onSubmit={(event) => void submitTransferRequest(event)}>
              <p className={styles.demoNotice}>
                Wallet transfers are reviewed by an administrator. Balances update only after approval.
              </p>
              <>
                  <label className={styles.field}>
                    <span>Send from</span>
                    <select
                      name="sourceAccountId"
                      onChange={(event) => {
                        setSourceAccountId(event.target.value);
                        setDestinationValue("");
                      }}
                      required
                      value={sourceAccountId}
                    >
                      <option value="">Select an account</option>
                      {(summary?.accounts ?? []).map((account) => {
                        const unavailableReason = getTransferUnavailableReason(account);
                        return (
                          <option
                            disabled={Boolean(unavailableReason)}
                            key={account.id}
                            value={account.id}
                          >
                            {summary?.user.firstName} {summary?.user.lastName}
                            {" · "}{account.accountType.toLowerCase()} · {account.currency}
                            {" · "}•••• {account.accountNumberLastFour}
                            {unavailableReason ? ` · ${unavailableReason}` : ""}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <div className={styles.recipientSelectRow}>
                    <label className={styles.field}>
                      <span>Send to</span>
                      {recipientsLoading ? (
                        <ListingSkeleton
                          label="eligible accounts"
                          rows={1}
                          showBrandLoader={false}
                        />
                      ) : (
                        <select
                          name="destination"
                          onChange={(event) => setDestinationValue(event.target.value)}
                          ref={recipientSelectRef}
                          required
                          value={destinationValue}
                        >
                          <option value="">Select an eligible account</option>
                          {ownDestinationAccounts.length > 0 && (
                            <optgroup label="Your accounts">
                              {ownDestinationAccounts.map((account) => (
                                <option
                                  key={account.id}
                                  value={`account:${account.id}`}
                                >
                                  {summary?.user.firstName} {summary?.user.lastName}
                                  {" · "}{account.accountType.toLowerCase()}
                                  {" · "}{account.currency}
                                  {" · "}•••• {account.accountNumberLastFour}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {eligibleRecipients.length > 0 && (
                            <optgroup label="Saved recipients">
                              {eligibleRecipients.map((recipient) => (
                                <option
                                  key={recipient.id}
                                  value={`recipient:${recipient.id}`}
                                >
                                  {recipient.accountHolderName} · {recipient.accountType.toLowerCase()}
                                  {recipient.internalAccount
                                    ? ` · ${recipient.internalAccount.currency}`
                                    : ""}
                                  {" · "}•••• {recipient.accountNumberLastFour}
                                </option>
                              ))}
                            </optgroup>
                          )}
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
                      <span aria-hidden="true" className={styles.addRecipientIcon}>
                        <DashboardIcon name="add" />
                      </span>
                      Add recipient
                    </button>
                  </div>
                  {addingRecipient && (
                    <section
                      aria-label="Add recipient"
                      className={styles.recipientEditor}
                    >
                      <label className={styles.field}>
                        <span>Surecrest account number</span>
                        <input
                          autoComplete="off"
                          inputMode="numeric"
                          maxLength={34}
                          minLength={4}
                          onChange={(event) => setRecipientAccountNumber(event.target.value)}
                          ref={recipientAccountNumberRef}
                          required
                          value={recipientAccountNumber}
                        />
                      </label>
                      <div className={styles.modalActions}>
                        <button
                          className={styles.buttonSecondary}
                          disabled={recipientBusy}
                          onClick={() => {
                            setAddingRecipient(false);
                            setRecipientAccountNumber("");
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
                    <span>Amount</span>
                    <input
                      max="10000"
                      min={sourceAccount?.currency
                        ? 1 / 10 ** currencyMinorUnits(sourceAccount.currency)
                        : "0.01"}
                      name="amount"
                      placeholder="0.00"
                      required
                      step={sourceAccount?.currency
                        ? 1 / 10 ** currencyMinorUnits(sourceAccount.currency)
                        : "0.01"}
                      type="number"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>Transaction description</span>
                    <input maxLength={255} name="description" placeholder="Optional" />
                  </label>
                  {!recipientsLoading && !modalError && !hasTransferDestination && (
                    <p className={styles.inlineNotice}>
                      No other eligible same-currency account or saved recipient is available.{" "}
                      <Link href="/dashboard/accounts" onClick={() => setModal(null)}>
                        Open another account
                      </Link>
                      {" "}or{" "}
                      <Link href="/dashboard/recipients" onClick={() => setModal(null)}>
                        manage recipients
                      </Link>
                    </p>
                  )}
                </>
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
                    !summary?.transferRequestsEnabled ||
                    activeAccounts.length === 0 ||
                    !hasTransferDestination ||
                    !destinationValue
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

function getTransferUnavailableReason(account: Account) {
  if (account.status !== "ACTIVE") return account.status.toLowerCase();
  if (account.transferSuspended) return "temporarily suspended";
  if (account.verificationStatus !== "VERIFIED") return "pending verification";
  if (account.isDemo) return "demo account unavailable";
  if (!account.transferAccess) return "transfer access disabled";
  return null;
}
