"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  currencyMinorUnits,
  isSupportedCurrency,
  supportedCurrencies,
} from "@/lib/currencies";
import {
  customerBaseCurrencyChangedEvent,
  customerBaseCurrencyStorageKey,
  customerDefaultAccountChangedEvent,
  customerDefaultAccountStorageKey,
} from "@/lib/customer-account-preference";
import ThemeToggle from "@/components/theme-toggle";
import DashboardModal from "./dashboard-modal";
import DashboardIcon, { type DashboardIconName } from "./dashboard-icon";
import { ListingSkeleton } from "./dashboard-skeleton";
import SupportPanel from "./support-panel";
import PinCodeModal from "./pin-code-modal";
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
  rail: "ACH" | "WIRE" | "SWIFT" | null;
  bankName: string | null;
  country: string | null;
  swiftBic: string | null;
  internalAccountId: string | null;
  internalAccount: { currency: string } | null;
};

type TransferMode = "DEFAULT" | "ACH" | "WIRE" | "SWIFT";

const transferModes: Array<{ value: TransferMode; label: string }> = [
  { value: "DEFAULT", label: "Default" },
  { value: "ACH", label: "ACH" },
  { value: "WIRE", label: "Wire" },
  { value: "SWIFT", label: "SWIFT" },
];

type DashboardToast = {
  kind: "error" | "success";
  message: string;
};

type DashboardSummary = {
  user: { loginId: string; firstName: string; lastName: string };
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
  { kind: "link", href: "/dashboard/notifications", label: "Notifications", icon: "notifications" },
  { kind: "link", href: "/dashboard/recipients", label: "Recipients", icon: "recipients" },
  { kind: "link", href: "/dashboard/cards", label: "Cards", icon: "cards" },
  { kind: "action", modal: "transfer", label: "Send money", section: "Transfer", icon: "send" },
  { kind: "link", href: "/dashboard/support", label: "Help & support", section: "Others", icon: "support" },
  { kind: "link", href: "/dashboard/loans", label: "Apply for a loan", icon: "loan" },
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
  const [baseCurrency, setBaseCurrency] = useState<(typeof supportedCurrencies)[number]>("USD");
  const [currencySelectorReady, setCurrencySelectorReady] = useState(false);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [recipientBusy, setRecipientBusy] = useState(false);
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [destinationValue, setDestinationValue] = useState("");
  const [recipientNotice, setRecipientNotice] = useState("");
  const [recipientAccountNumber, setRecipientAccountNumber] = useState("");
  const [recipientFields, setRecipientFields] = useState<Record<string, string>>({});
  const [recipientKind, setRecipientKind] = useState<"surecrest" | "ACH" | "WIRE" | "SWIFT">("surecrest");
  const [transferMode, setTransferMode] = useState<TransferMode>("DEFAULT");
  const recipientAccountNumberRef = useRef<HTMLInputElement>(null);
  const recipientSelectRef = useRef<HTMLSelectElement>(null);
  const [modal, setModal] = useState<"transfer" | "support" | null>(null);
  const [profileMenuPath, setProfileMenuPath] = useState<string | null>(null);
  const profileMenuWrapRef = useRef<HTMLDivElement>(null);
  const profileToggleRef = useRef<HTMLButtonElement>(null);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<DashboardToast | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [transferSuspensionNotice, setTransferSuspensionNotice] = useState(false);
  const [modalError, setModalError] = useState("");
  const [transactionPinModalOpen, setTransactionPinModalOpen] = useState(false);
  const [transactionPinModalError, setTransactionPinModalError] = useState("");
  const [pendingTransferBody, setPendingTransferBody] = useState<Record<string, unknown> | null>(null);
  const [transferReceipt, setTransferReceipt] = useState<{
    reference: string;
    amount: string;
    currency: string;
    description: string;
    senderName: string;
    senderAccount: string;
    receiverName: string;
    receiverAccount: string;
    createdAt: string;
  } | null>(null);
  const menuOpen = profileMenuPath === pathname;
  const mobileNavOpen = mobileNavPath === pathname;
  const rewardPoints =
    summary?.accounts.reduce((total, account) => total + Number(account.rewardPoints), 0) ?? 0;

  useEffect(() => {
    setCurrencySelectorReady(true);
  }, []);

  useEffect(() => {
    const updateBaseCurrencyFromAccount = (event: Event) => {
      if (!(event instanceof CustomEvent) || !summary) return;
      if (window.localStorage.getItem(customerBaseCurrencyStorageKey(summary.user.loginId))) {
        return;
      }
      const accountId = (event.detail as { accountId?: unknown } | null)?.accountId;
      const account = summary.accounts.find((item) => item.id === accountId);
      if (account && isSupportedCurrency(account.currency)) {
        setBaseCurrency(account.currency);
      }
    };
    window.addEventListener(
      customerDefaultAccountChangedEvent,
      updateBaseCurrencyFromAccount,
    );
    return () =>
      window.removeEventListener(
        customerDefaultAccountChangedEvent,
        updateBaseCurrencyFromAccount,
      );
  }, [summary]);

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
    const result = (await response.json()) as DashboardSummary;
    setSummary(result);
    const savedAccountId = window.localStorage.getItem(
      customerDefaultAccountStorageKey(result.user.loginId),
    );
    const defaultAccount =
      result.accounts.find((account) => account.id === savedAccountId) ??
      result.accounts.find((account) => account.status === "ACTIVE") ??
      result.accounts[0];
    const savedCurrency = window.localStorage.getItem(
      customerBaseCurrencyStorageKey(result.user.loginId),
    );
    const preferredCurrency = savedCurrency ?? "";
    const accountCurrency = defaultAccount?.currency ?? "";
    const nextBaseCurrency = isSupportedCurrency(preferredCurrency)
      ? preferredCurrency
      : isSupportedCurrency(accountCurrency)
        ? accountCurrency
        : "USD";
    setBaseCurrency(nextBaseCurrency);
  }, [router]);

  function chooseBaseCurrency(currency: (typeof supportedCurrencies)[number]) {
    setBaseCurrency(currency);
    if (!summary) return;
    window.localStorage.setItem(
      customerBaseCurrencyStorageKey(summary.user.loginId),
      currency,
    );
    window.dispatchEvent(
      new CustomEvent(customerBaseCurrencyChangedEvent, { detail: { currency } }),
    );
  }

  const loadUnreadNotificationCount = useCallback(async () => {
    const response = await fetch("/api/account/notifications", {
      cache: "no-store",
    });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) {
      throw new Error("Could not load notification count.");
    }
    const result = (await response.json()) as { unreadCount?: number };
    setUnreadNotificationCount(result.unreadCount ?? 0);
  }, [router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadUnreadNotificationCount().catch((loadError: unknown) => {
        if (active) {
          setToast({
            kind: "error",
            message:
              loadError instanceof Error
                ? loadError.message
                : "Could not load notifications.",
          });
        }
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("customer-notifications-updated", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("customer-notifications-updated", refresh);
    };
  }, [loadUnreadNotificationCount, pathname]);

  const openModal = useCallback(
    (kind: "transfer" | "support") => {
      setModalError("");
      setAddingRecipient(false);
      setRecipientNotice("");
      setSourceAccountId("");
      setDestinationValue("");
      setRecipientAccountNumber("");
      setRecipientFields({});
      setRecipientKind("surecrest");
      setTransferMode("DEFAULT");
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
    if (addingRecipient && recipientKind === "surecrest") {
      recipientAccountNumberRef.current?.focus();
    }
  }, [addingRecipient, recipientKind]);

  function updateRecipientField(field: string, value: string) {
    setRecipientFields((current) => ({ ...current, [field]: value }));
  }

  async function saveTransferRecipient() {
    setRecipientBusy(true);
    setModalError("");
    setRecipientNotice("");

    try {
      const recipientDetails =
        recipientKind === "surecrest"
          ? { accountNumber: recipientAccountNumber }
          : { ...recipientFields, rail: recipientKind };
      const response = await fetch("/api/account/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipientDetails),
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
      setRecipientFields({});
      setAddingRecipient(false);
      setRecipientKind("surecrest");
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
    const selectedRecipient =
      destinationKind === "recipient"
        ? recipients.find((recipient) => recipient.id === destinationId)
        : null;
    const body: Record<string, unknown> = {
      sourceAccountId: formData.get("sourceAccountId"),
      ...(destinationKind === "account"
        ? { destinationAccountId: destinationId }
        : {
            recipientId: destinationKind === "recipient" ? destinationId : "",
            ...(selectedRecipient?.rail ? { rail: selectedRecipient.rail } : {}),
          }),
      amount: formData.get("amount"),
      description: formData.get("description"),
      authenticatorCode: formData.get("authenticatorCode"),
    };
    setPendingTransferBody(body);
    setTransactionPinModalOpen(true);
  }

  async function submitTransferWithPin(pin: string) {
    if (!pendingTransferBody) return;
    setTransactionPinModalError("");
    setBusy(true);
    setModalError("");

    try {
      const response = await fetch("/api/account/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...pendingTransferBody, transactionPin: pin }),
      });
      const result = (await response.json()) as {
        error?: string;
        code?: string;
        external?: boolean;
        peerToPeer?: boolean;
        requestId?: string;
        remainingAttempts?: number;
      };
      if (!response.ok) {
        if (result.code === "TRANSFER_SUSPENDED") {
          setModal(null);
          setTransferSuspensionNotice(true);
          return;
        }
        const attempts =
          typeof result.remainingAttempts === "number"
            ? ` ${result.remainingAttempts} attempt${result.remainingAttempts === 1 ? "" : "s"} remaining.`
            : "";
        throw new Error(
          response.status === 423
            ? result.error ?? "Invalid transaction PIN. Account locked."
            : `${result.error ?? "Invalid transaction PIN"}${attempts}`,
        );
      }

      setModal(null);
      setTransactionPinModalOpen(false);
      setPendingTransferBody(null);
      if (result.peerToPeer) {
        const sourceId = String(pendingTransferBody.sourceAccountId ?? "");
        const sourceAccount = summary?.accounts.find((account) => account.id === sourceId);
        const destinationId = String(pendingTransferBody.destinationAccountId ?? "");
        const recipientId = String(pendingTransferBody.recipientId ?? "");
        const destinationAccount = summary?.accounts.find((account) => account.id === destinationId);
        const recipient = recipients.find((item) => item.id === recipientId);
        setTransferReceipt({
          reference: result.requestId ?? "",
          amount: String(pendingTransferBody.amount ?? ""),
          currency: sourceAccount?.currency ?? "",
          description: String(pendingTransferBody.description ?? "") || "Bank transfer",
          senderName: `${summary?.user.firstName ?? ""} ${summary?.user.lastName ?? ""}`.trim(),
          senderAccount: sourceAccount ? `•••• ${sourceAccount.accountNumberLastFour}` : "",
          receiverName:
            destinationAccount
              ? `${summary?.user.firstName ?? ""} ${summary?.user.lastName ?? ""}`.trim()
              : recipient?.accountHolderName ?? "",
          receiverAccount:
            destinationAccount
              ? `•••• ${destinationAccount.accountNumberLastFour}`
              : recipient
                ? `•••• ${recipient.accountNumberLastFour}`
                : "",
          createdAt: new Date().toISOString(),
        });
      } else {
        setToast({
          kind: "success",
          message: result.external
            ? "External transfer request submitted and funds reserved. An administrator will complete it outside this app."
            : "Transfer request submitted. Balances update after administrator approval.",
        });
      }
      window.dispatchEvent(new Event("dashboard:refresh"));
    } catch (actionError) {
      setTransactionPinModalError(
        actionError instanceof Error
          ? actionError.message
          : "Invalid transaction PIN",
      );
      setModalError("");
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
  const modeRecipients =
    transferMode === "DEFAULT"
      ? eligibleRecipients
      : eligibleRecipients.filter((recipient) => recipient.rail === transferMode);
  const modeDestinationAccounts =
    transferMode === "DEFAULT" ? ownDestinationAccounts : [];
  const hasTransferDestination =
    modeDestinationAccounts.length > 0 || modeRecipients.length > 0;
  const selectedRecipientForUi =
    destinationValue.startsWith("recipient:")
      ? recipients.find(
          (recipient) => recipient.id === destinationValue.slice("recipient:".length),
        )
      : null;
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
            onClick={() => openModal("support")}
            type="button"
          >
            <DashboardIcon name="support" />
            Help &amp; support
          </button>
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
            <label className={styles.baseCurrencySelector}>
              <span aria-hidden="true" className={styles.currencySymbolIcon}>
                {currencySelectorReady ? getCurrencySymbol(baseCurrency) : "$"}
              </span>
              <span aria-hidden="true" className={styles.currencyCode}>
                {currencySelectorReady ? baseCurrency : "USD"}
              </span>
              <span className={styles.srOnly}>Total asset currency</span>
              <select
                aria-label="Currency for total assets"
                disabled={!summary}
                onChange={(event) => {
                  if (isSupportedCurrency(event.target.value)) {
                    chooseBaseCurrency(event.target.value);
                  }
                }}
                value={currencySelectorReady ? baseCurrency : "USD"}
              >
                {supportedCurrencies.map((currency) => (
                  <option key={currency} value={currency}>
                    {getCurrencySymbol(currency)} · {currency}
                  </option>
                ))}
              </select>
              <svg
                aria-hidden="true"
                className={styles.currencySelectorChevron}
                fill="none"
                height="12"
                viewBox="0 0 24 24"
                width="12"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </label>
          <Link
            aria-label={
              unreadNotificationCount > 0
                ? `Notifications, ${unreadNotificationCount} unread`
                : "Notifications"
            }
            className={styles.notificationButton}
            href="/dashboard/notifications"
            title="Notifications"
          >
            <DashboardIcon name="notifications" />
            {unreadNotificationCount > 0 && (
              <span aria-hidden="true" className={styles.notificationBadge}>
                {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
              </span>
            )}
          </Link>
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
                  <div className={styles.profileThemeControl}>
                    <span>Dark mode</span>
                    <ThemeToggle menuItem />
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
                  <button
                    onClick={() => {
                      setProfileMenuPath(null);
                      openModal("support");
                    }}
                    role="menuitem"
                    type="button"
                  >
                    Help &amp; support
                  </button>
                  <button onClick={() => void signOut()} role="menuitem" type="button">
                    Sign out
                  </button>
                </div>
              )}
            </div>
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
              {(transferMode !== "DEFAULT" || selectedRecipientForUi?.rail) && (
                <p className={styles.demoNotice}>
                  External bank requests reserve funds and require administrator review. Payment is completed outside this app; confirmation records the bank reference.
                </p>
              )}
              <>
                  <div
                    aria-label="Transfer type"
                    className={styles.transferModeTabs}
                    role="group"
                  >
                    {transferModes.map((mode) => (
                      <button
                        aria-pressed={transferMode === mode.value}
                        className={styles.transferModeTab}
                        disabled={addingRecipient}
                        key={mode.value}
                        onClick={() => {
                          setTransferMode(mode.value);
                          if (mode.value !== "DEFAULT") {
                            const [kind, id] = destinationValue.split(":", 2);
                            const currentRecipient =
                              kind === "recipient"
                                ? recipients.find((recipient) => recipient.id === id)
                                : null;
                            if (currentRecipient?.rail !== mode.value) {
                              setDestinationValue("");
                            }
                          }
                        }}
                        type="button"
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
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
                          <option value="">Choose beneficiaries</option>
                          {modeDestinationAccounts.length > 0 && (
                            <optgroup label="Your accounts">
                              {modeDestinationAccounts.map((account) => (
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
                          {modeRecipients.length > 0 && (
                            <optgroup label="Saved recipients">
                              {modeRecipients.map((recipient) => (
                                <option
                                  key={recipient.id}
                                  value={`recipient:${recipient.id}`}
                                >
                                  {recipient.accountHolderName}
                                  {recipient.rail ? ` · ${recipient.rail}` : ` · ${recipient.accountType.toLowerCase()}`}
                                  {recipient.bankName ? ` · ${recipient.bankName}` : ""}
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
                        setRecipientKind(
                          transferMode === "DEFAULT" ? "surecrest" : transferMode,
                        );
                        setRecipientFields({});
                        setAddingRecipient(true);
                      }}
                      type="button"
                    >
                      <span aria-hidden="true" className={styles.addRecipientIcon}>
                        <DashboardIcon name="add" />
                      </span>
                      {transferMode === "DEFAULT"
                        ? "Add recipient"
                        : `Add ${transferMode} recipient`}
                    </button>
                  </div>
                  {addingRecipient && (
                    <section
                      aria-label="Add recipient"
                      className={styles.recipientEditor}
                    >
                      <label className={styles.field}>
                        <span>Transfer type</span>
                        <select
                          onChange={(event) => {
                            const nextKind = event.target.value as typeof recipientKind;
                            setRecipientKind(nextKind);
                            setRecipientAccountNumber("");
                            setRecipientFields({
                              ...(nextKind === "ACH" || nextKind === "WIRE"
                                ? { country: "United States", accountType: "CHECKING" }
                                : {}),
                            });
                          }}
                          value={recipientKind}
                        >
                          <option value="surecrest">Surecrest account</option>
                          <option value="ACH">ACH (US bank)</option>
                          <option value="WIRE">Wire (US bank)</option>
                          <option value="SWIFT">SWIFT (international)</option>
                        </select>
                      </label>
                      <div
                        className={styles.recipientBankForm}
                      >
                      {recipientKind === "surecrest" ? (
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
                      ) : (
                        <>
                          <p className={styles.inlineNotice}>
                            External bank transfers require administrator review and are not sent
                            through a bank network by this app.
                          </p>
                          <label className={styles.field}>
                            <span>Recipient full legal name</span>
                            <input
                              autoComplete="name"
                              maxLength={150}
                              name="accountHolderName"
                              onChange={(event) => updateRecipientField("accountHolderName", event.target.value)}
                              required
                              value={recipientFields.accountHolderName ?? ""}
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Bank name</span>
                            <input autoComplete="organization" maxLength={150} name="bankName" onChange={(event) => updateRecipientField("bankName", event.target.value)} required value={recipientFields.bankName ?? ""} />
                          </label>
                          <label className={styles.field}>
                            <span>Bank country</span>
                            <input
                              autoComplete="country-name"
                              maxLength={100}
                              name="country"
                              onChange={(event) => updateRecipientField("country", event.target.value)}
                              required
                              value={recipientFields.country ?? ""}
                            />
                          </label>
                          {recipientKind !== "SWIFT" ? (
                            <>
                              <label className={styles.field}>
                                <span>Account type</span>
                                <select name="accountType" onChange={(event) => updateRecipientField("accountType", event.target.value)} required value={recipientFields.accountType ?? "CHECKING"}>
                                  <option value="CHECKING">Checking</option>
                                  <option value="SAVINGS">Savings</option>
                                  <option value="CURRENT">Current</option>
                                </select>
                              </label>
                              <label className={styles.field}>
                                <span>9-digit US routing number</span>
                                <input autoComplete="off" inputMode="numeric" maxLength={9} minLength={9} name="routingNumber" onChange={(event) => updateRecipientField("routingNumber", event.target.value)} pattern="[0-9]{9}" required value={recipientFields.routingNumber ?? ""} />
                              </label>
                              <label className={styles.field}>
                                <span>Account number</span>
                                <input autoComplete="off" maxLength={34} minLength={4} name="accountNumber" onChange={(event) => updateRecipientField("accountNumber", event.target.value)} required value={recipientFields.accountNumber ?? ""} />
                              </label>
                            </>
                          ) : (
                            <>
                              <label className={styles.field}>
                                <span>SWIFT / BIC</span>
                                <input autoComplete="off" maxLength={11} minLength={8} name="swiftBic" onChange={(event) => updateRecipientField("swiftBic", event.target.value)} pattern="[A-Za-z0-9]{8}([A-Za-z0-9]{3})?" required value={recipientFields.swiftBic ?? ""} />
                              </label>
                              <label className={styles.field}>
                                <span>IBAN</span>
                                <input autoComplete="off" maxLength={34} minLength={8} name="iban" onChange={(event) => updateRecipientField("iban", event.target.value)} required value={recipientFields.iban ?? ""} />
                              </label>
                              <label className={styles.field}>
                                <span>Bank address</span>
                                <input autoComplete="street-address" maxLength={255} name="bankAddress" onChange={(event) => updateRecipientField("bankAddress", event.target.value)} required value={recipientFields.bankAddress ?? ""} />
                              </label>
                              <label className={styles.field}>
                                <span>Recipient address</span>
                                <input autoComplete="street-address" maxLength={255} name="recipientAddress" onChange={(event) => updateRecipientField("recipientAddress", event.target.value)} required value={recipientFields.recipientAddress ?? ""} />
                              </label>
                            </>
                          )}
                        </>
                      )}
                      <div className={styles.modalActions}>
                        <button
                          className={styles.buttonSecondary}
                          disabled={recipientBusy}
                          onClick={() => {
                            setAddingRecipient(false);
                            setRecipientAccountNumber("");
                            setRecipientFields({});
                            setRecipientKind("surecrest");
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
                  {(transferMode !== "DEFAULT" || selectedRecipientForUi?.rail) && (
                    <label className={styles.field}>
                      <span>Authenticator app code</span>
                      <input
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        maxLength={6}
                        minLength={6}
                        name="authenticatorCode"
                        pattern="[0-9]{6}"
                        required
                        type="text"
                      />
                    </label>
                  )}
                  {!recipientsLoading && !modalError && !hasTransferDestination && (
                    <p className={styles.inlineNotice}>
                      {transferMode === "DEFAULT"
                        ? "No other eligible same-currency account or saved recipient is available. "
                        : `No saved ${transferMode} beneficiary is available. `}
                      <Link href="/dashboard/recipients" onClick={() => setModal(null)}>
                        Manage recipients
                      </Link>
                      {transferMode === "DEFAULT" && (
                        <>
                          {" "}or{" "}
                          <Link href="/dashboard/accounts" onClick={() => setModal(null)}>
                            open another account
                          </Link>
                        </>
                      )}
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
      {transactionPinModalOpen && (
        <PinCodeModal
          busy={busy}
          description="Enter your four-digit transaction PIN."
          fields={[{ key: "pin", label: "Transaction PIN", kind: "pin" }]}
          onClose={() => {
            setTransactionPinModalOpen(false);
            setPendingTransferBody(null);
            setTransactionPinModalError("");
          }}
          onSubmit={(values) => submitTransferWithPin(values.pin)}
          title="Authorize transaction"
          toast={transactionPinModalError}
        />
      )}
      {transferReceipt && (
        <DashboardModal
          onClose={() => setTransferReceipt(null)}
          title="Transaction successful"
        >
          <div className={styles.transferReceipt}>
            <div className={styles.receiptWatermark} aria-hidden="true">
              SURECREST
            </div>
            <header className={styles.receiptHeader}>
              <Image
                alt=""
                className={styles.receiptEmblem}
                height={44}
                src="/images/surecrest-emblem-navy-gold.png"
                width={44}
              />
              <div>
                <strong>Surecrest Bank</strong>
                <span>Bank transfer receipt</span>
              </div>
            </header>
            <div className={styles.receiptStatus}>Transaction successful</div>
            <dl className={styles.receiptDetails}>
              <div><dt>Reference</dt><dd>{transferReceipt.reference || "Pending"}</dd></div>
              <div><dt>Date & time</dt><dd>{new Date(transferReceipt.createdAt).toLocaleString("en-US")}</dd></div>
              <div><dt>Amount</dt><dd>{formatReceiptAmount(transferReceipt.amount, transferReceipt.currency)}</dd></div>
              <div><dt>Sender name</dt><dd>{transferReceipt.senderName}</dd></div>
              <div><dt>Sender account</dt><dd>{transferReceipt.senderAccount}</dd></div>
              <div><dt>Receiver name</dt><dd>{transferReceipt.receiverName}</dd></div>
              <div><dt>Receiver account</dt><dd>{transferReceipt.receiverAccount}</dd></div>
              <div><dt>Description</dt><dd>{transferReceipt.description}</dd></div>
              <div><dt>Status</dt><dd>Successful</dd></div>
            </dl>
            <div className={styles.modalActions}>
              <button
                className={styles.buttonSecondary}
                onClick={() => void shareTransferReceipt(transferReceipt)}
                type="button"
              >
                Share receipt
              </button>
              <button
                className={styles.buttonPrimary}
                onClick={() => window.print()}
                type="button"
              >
                Print receipt
              </button>
            </div>
          </div>
        </DashboardModal>
      )}
    </div>
  );
}

function formatReceiptAmount(amount: string, currency: string) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return `${currency} ${amount}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
  }).format(numericAmount);
}

async function shareTransferReceipt(receipt: {
  reference: string;
  amount: string;
  currency: string;
  description: string;
  senderName: string;
  senderAccount: string;
  receiverName: string;
  receiverAccount: string;
  createdAt: string;
}) {
  const text = [
    "Surecrest Bank — Bank transfer receipt",
    `Status: Successful`,
    `Reference: ${receipt.reference}`,
    `Amount: ${formatReceiptAmount(receipt.amount, receipt.currency)}`,
    `Sender: ${receipt.senderName} ${receipt.senderAccount}`,
    `Receiver: ${receipt.receiverName} ${receipt.receiverAccount}`,
    `Description: ${receipt.description}`,
    `Date: ${new Date(receipt.createdAt).toLocaleString("en-US")}`,
  ].join("\n");

  if (navigator.share) {
    await navigator.share({ title: "Surecrest Bank transfer receipt", text });
    return;
  }
  await navigator.clipboard.writeText(text);
}

function getTransferUnavailableReason(account: Account) {
  if (account.status !== "ACTIVE") return account.status.toLowerCase();
  if (account.transferSuspended) return "temporarily suspended";
  if (account.verificationStatus !== "VERIFIED") return "pending verification";
  if (account.isDemo) return "demo account unavailable";
  if (!account.transferAccess) return "transfer access disabled";
  return null;
}

function getCurrencySymbol(currency: string) {
  const symbols: Record<string, string> = {
    USD: "$",
    EUR: "€",
    GBP: "£",
    CAD: "C$",
    JPY: "¥",
    CNY: "¥",
  };
  return symbols[currency] ?? currency;
}
