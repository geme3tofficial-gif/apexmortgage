"use client";

import { useEffect } from "react";
import styles from "../admin.module.css";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin dashboard request failed.", error);
  }, [error]);

  return (
    <div className={styles.errorState} role="alert">
      <h1>We could not load the admin dashboard.</h1>
      <p>Try again. If the problem continues, contact your system administrator.</p>
      <button className={styles.primaryButton} onClick={reset} type="button">
        Try again
      </button>
    </div>
  );
}
