import type { Metadata } from "next";
import Brand from "@/components/brand";
import AdminLoginForm from "./form";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: "Admin sign in" };

export default function AdminLoginPage() {
  return (
    <main className={styles.loginPage}>
      <div className={styles.loginCard}>
        <Brand />
        <p className={styles.eyebrow}>Restricted access</p>
        <h1>Administrator sign in</h1>
        <p className={styles.loginDescription}>
          Sign in with an authorized Surecrest Bank administrator account.
        </p>
        <AdminLoginForm />
      </div>
    </main>
  );
}
