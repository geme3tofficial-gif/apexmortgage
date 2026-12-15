import Link from "next/link";
import type { ReactNode } from "react";
import Brand from "./brand";
import UiIcon from "./ui-icon";

export default function AuthShell({
  eyebrow,
  title,
  description,
  children,
  wide = false,
  panelStyle = "standard",
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  wide?: boolean;
  panelStyle?: "standard" | "login-glass" | "authenticator-glass";
}) {
  return (
    <div className="auth-page">
      <header className="auth-header">
        <div className="auth-topbar">
          <div className="auth-topbar-inner">
            <span className="auth-security-label">
              <UiIcon name="lock" size={14} />
              Secure online access
            </span>
            <Link className="auth-help-link" href="/contactus">
              <UiIcon name="support" size={15} />
              Need help? Contact us
            </Link>
          </div>
        </div>
        <div className="auth-logo-bar">
          <Brand light />
        </div>
      </header>
      <main className="auth-scene">
        <section
          aria-labelledby="auth-title"
          className={`auth-form-wrap${wide ? " auth-form-wrap-wide" : ""}`}
        >
          <div
            className={`auth-form-panel${panelStyle !== "standard" ? ` auth-form-panel-${panelStyle}` : ""}`}
          >
            <div className="auth-heading">
              <span className="eyebrow">{eyebrow}</span>
              <h1 id="auth-title">{title}</h1>
              <p>{description}</p>
            </div>
            {children}
          </div>
        </section>
      </main>
      <footer className="auth-footer">
        <p className="auth-trust-note">
          <UiIcon name="shield-home" size={18} />
          Secure online financing, supported by Surecrest Bank.
        </p>
        <span>Surecrest Bank Online Services · All rights reserved</span>
      </footer>
    </div>
  );
}
