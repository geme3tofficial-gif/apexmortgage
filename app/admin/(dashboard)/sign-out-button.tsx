"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "../admin.module.css";

export default function AdminSignOutButton() {
  const router = useRouter();
  const [error, setError] = useState("");

  async function signOut() {
    setError("");

    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Sign-out failed. Please try again.");
      }

      router.replace("/admin/login");
    } catch {
      setError("Sign-out failed. Please try again.");
    }
  }

  return (
    <>
      <button
        className={styles.signOutButton}
        onClick={signOut}
        type="button"
      >
        Sign out
      </button>
      {error && (
        <span aria-live="polite" className={styles.formError} role="alert">
          {error}
        </span>
      )}
    </>
  );
}
