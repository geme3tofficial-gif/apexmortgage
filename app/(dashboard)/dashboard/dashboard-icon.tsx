import type { ReactNode } from "react";

export type DashboardIconName =
  | "overview"
  | "accounts"
  | "transactions"
  | "currency"
  | "recipients"
  | "cards"
  | "notifications"
  | "send"
  | "add"
  | "support"
  | "loan"
  | "settings"
  | "security"
  | "logout";

export default function DashboardIcon({ name }: { name: DashboardIconName }) {
  let icon: ReactNode;

  switch (name) {
    case "overview":
      icon = (
        <>
          <rect height="7" rx="1.5" width="7" x="3" y="3" />
          <rect height="7" rx="1.5" width="7" x="14" y="3" />
          <rect height="7" rx="1.5" width="7" x="3" y="14" />
          <rect height="7" rx="1.5" width="7" x="14" y="14" />
        </>
      );
      break;
    case "accounts":
      icon = (
        <>
          <path d="m3 10 9-6 9 6M4 10h16M5 10v8M9 10v8M15 10v8M19 10v8M3 19h18" />
        </>
      );
      break;
    case "transactions":
      icon = <path d="M4 7h15l-3-3m4 13H5l3 3" />;
      break;
    case "currency":
      icon = (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M16 8.5c-.7-.8-1.7-1.2-3-1.2-1.6 0-2.7.8-2.7 2s1 1.8 2.7 2.2 2.7 1 2.7 2.2-1.2 2-2.9 2c-1.3 0-2.4-.5-3.2-1.4M13 5.5v13" />
        </>
      );
      break;
    case "recipients":
      icon = (
        <>
          <circle cx="9" cy="8" r="4" />
          <path d="M3 21v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6" />
        </>
      );
      break;
    case "cards":
      icon = (
        <>
          <rect height="15" rx="2" width="20" x="2" y="4.5" />
          <path d="M2 9h20M6 15h4" />
        </>
      );
      break;
    case "notifications":
      icon = (
        <>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </>
      );
      break;
    case "send":
      icon = <path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" />;
      break;
    case "add":
      icon = <path d="M12 5v14M5 12h14" />;
      break;
    case "support":
      icon = (
        <>
          <path d="M4 14v-3a8 8 0 0 1 16 0v3" />
          <path d="M4 13H3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h3v-7H4ZM20 13h1a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3v-7h2ZM17 20a5 5 0 0 1-5 2" />
        </>
      );
      break;
    case "loan":
      icon = (
        <>
          <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z" />
          <path d="M9 21v-7h6v7" />
        </>
      );
      break;
    case "settings":
      icon = (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4L7.8 15a8 8 0 0 1 0-1.8l-1.5-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8H14l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.5 1.1a8 8 0 0 1 0 1.8Z" />
        </>
      );
      break;
    case "security":
      icon = (
        <>
          <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      );
      break;
    case "logout":
      icon = (
        <>
          <path d="M10 17l5-5-5-5M15 12H3" />
          <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
        </>
      );
      break;
  }

  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      height="18"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
      width="18"
    >
      {icon}
    </svg>
  );
}
