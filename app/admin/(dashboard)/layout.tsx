import type { ReactNode } from "react";
import Link from "next/link";
import Brand from "@/components/brand";
import ThemeToggle from "@/components/theme-toggle";
import AdminSignOutButton from "./sign-out-button";
import styles from "../admin.module.css";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.adminRoot}>
      <header className={styles.topbar}>
        <Brand />
        <div className={styles.topbarActions}>
          <ThemeToggle />
          <span>Administration</span>
          <AdminSignOutButton />
        </div>
      </header>
      <div className={styles.adminBody}>
        <aside className={styles.sidebar}>
          <p className={styles.sidebarLabel}>Workspace</p>
          <Link className={styles.navLink} href="/admin">
            System overview
          </Link>
          <Link className={styles.navLink} href="/admin/users">
            Users
          </Link>
          <Link className={styles.navLink} href="/admin/accounts">
            Accounts
          </Link>
          <Link className={styles.navLink} href="/admin/branches">
            Branches
          </Link>
          <Link className={styles.navLink} href="/admin/counter-transactions">
            Counter transactions
          </Link>
          <Link className={styles.navLink} href="/admin/money-movements">
            Requests &amp; staff
          </Link>
          <Link className={styles.navLink} href="/admin/security">
            Security
          </Link>
          <p className={styles.sidebarNote}>
            Account review changes are recorded in the audit log.
          </p>
        </aside>
        <main className={styles.mainContent}>{children}</main>
      </div>
    </div>
  );
}
