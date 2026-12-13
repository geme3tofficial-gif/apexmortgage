"use client";

import { useState, type FormEvent } from "react";
import styles from "./dashboard.module.css";

const faqs = [
  {
    question: "What are the bank's operating hours?",
    answer: "Support requests can be submitted at any time. A team member will follow up during business hours.",
  },
  {
    question: "Does Surecrest Bank offer online account services?",
    answer: "You can review your account overview, ledger activity, saved recipients, and security settings here.",
  },
  {
    question: "How can I reset my online banking password?",
    answer: "Open Settings from your profile menu to change your password after verifying your current password.",
  },
  {
    question: "How can I transfer money to another account?",
    answer: "Use Send money to create a simulated transfer to a saved recipient. No real funds are moved.",
  },
  {
    question: "Does Surecrest Bank offer loans?",
    answer: "Use Apply for a loan to submit a request for review. A request is not an approval or loan offer.",
  },
];

export default function SupportPanel({
  onSubmitted,
}: {
  onSubmitted?: () => void;
}) {
  const [tab, setTab] = useState<"contact" | "answers">("contact");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/account/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          subject: formData.get("subject"),
          category: formData.get("category"),
          description: formData.get("description"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not send your request.");
      form.reset();
      setMessage("Your support request has been sent.");
      onSubmitted?.();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Could not send your request.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.supportPanel}>
      <div aria-label="Support options" className={styles.supportTabs} role="group">
        <button
          aria-pressed={tab === "contact"}
          className={tab === "contact" ? styles.supportTabActive : styles.supportTab}
          onClick={() => setTab("contact")}
          type="button"
        >
          Contact us
        </button>
        <button
          aria-pressed={tab === "answers"}
          className={tab === "answers" ? styles.supportTabActive : styles.supportTab}
          onClick={() => setTab("answers")}
          type="button"
        >
          Find answers
        </button>
      </div>

      {tab === "contact" ? (
        <form className={styles.formStack} onSubmit={(event) => void submitTicket(event)}>
          <label className={styles.field}>
            <span>Email address</span>
            <input autoComplete="email" maxLength={254} name="email" required type="email" />
          </label>
          <label className={styles.field}>
            <span>Subject</span>
            <input maxLength={160} name="subject" required />
          </label>
          <label className={styles.field}>
            <span>Issue category</span>
            <select name="category" required>
              <option value="">Select a category</option>
              <option value="account">Account</option>
              <option value="transfers">Transfers</option>
              <option value="cards">Cards</option>
              <option value="loans">Loans</option>
              <option value="security">Security</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Description</span>
            <textarea maxLength={4000} minLength={8} name="description" required />
          </label>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          {message && <p className={styles.success} role="status">{message}</p>}
          <div className={styles.formActions}>
            <button className={styles.buttonPrimary} disabled={busy} type="submit">
              {busy ? "Sending..." : "Send"}
            </button>
          </div>
        </form>
      ) : (
        <div aria-label="Frequently asked questions" className={styles.faqList}>
          {faqs.map((faq) => (
            <details className={styles.faqItem} key={faq.question}>
              <summary>{faq.question}</summary>
              <p>{faq.answer}</p>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
