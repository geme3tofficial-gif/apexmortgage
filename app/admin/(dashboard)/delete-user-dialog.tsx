"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "../admin.module.css";

type DeletionScope = "personal" | "full";

const deletionDetails: Record<
  DeletionScope,
  { title: string; confirmation: string; description: string }
> = {
  personal: {
    title: "Erase personal data; retain financial history",
    confirmation: "ERASE PERSONAL DATA",
    description:
      "The login and identifying profile data are removed, linked accounts are closed and anonymized, and support, application, security, and appeal data are erased. Balances, ledger entries, and admin audit history are retained.",
  },
  full: {
    title: "Erase all user data and history",
    confirmation: "DELETE EVERYTHING",
    description:
      "This permanently removes the user's accounts, balances, transactions, support and appeal records, and audit history. If a transaction is shared with another user's records, this option is blocked to protect their history. A target-free system audit event is retained.",
  },
};

export default function DeleteUserDialog({
  userId,
  userName,
  onClose,
  onDeleted,
}: {
  userId: string;
  userName: string;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [scope, setScope] = useState<DeletionScope>("personal");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const details = deletionDetails[scope];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "purge",
            scope,
            reason,
            confirmation,
          }),
        },
      );
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Could not delete this user's data.");
      }

      await onDeleted();
      dialogRef.current?.close();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete this user's data.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      aria-labelledby="delete-user-title"
      className={styles.deleteDialog}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <header className={styles.managementHeader}>
        <div>
          <p className={styles.eyebrow}>Permanent data action</p>
          <h2 id="delete-user-title">Delete {userName}?</h2>
        </div>
        <button
          aria-label="Close delete user dialog"
          className={styles.modalClose}
          disabled={busy}
          onClick={() => dialogRef.current?.close()}
          type="button"
        >
          ×
        </button>
      </header>
      <form className={styles.accountActionForm} onSubmit={submit}>
        <label className={styles.loginField}>
          <span>Choose what to delete</span>
          <select
            onChange={(event) => {
              const nextScope = event.target.value;
              if (nextScope === "personal" || nextScope === "full") {
                setScope(nextScope);
                setConfirmation("");
              }
            }}
            value={scope}
          >
            <option value="personal">{deletionDetails.personal.title}</option>
            <option value="full">{deletionDetails.full.title}</option>
          </select>
        </label>
        <p className={styles.actionDescription}>{details.description}</p>
        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
        <label className={styles.loginField}>
          <span>Admin reason</span>
          <textarea
            maxLength={500}
            minLength={8}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Do not include the user's personal details."
            required
            value={reason}
          />
        </label>
        <label className={styles.loginField}>
          <span>Type {details.confirmation} to confirm</span>
          <input
            autoComplete="off"
            onChange={(event) => setConfirmation(event.target.value)}
            required
            value={confirmation}
          />
        </label>
        <div className={styles.deleteDialogActions}>
          <button
            className={styles.secondaryButton}
            disabled={busy}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            Cancel
          </button>
          <button
            className={styles.dangerButton}
            disabled={
              busy ||
              confirmation !== details.confirmation ||
              reason.trim().length < 8
            }
            type="submit"
          >
            {busy ? "Deleting..." : "Delete user data"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
