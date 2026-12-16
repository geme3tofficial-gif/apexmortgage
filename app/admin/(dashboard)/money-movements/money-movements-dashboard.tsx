"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyAmount } from "@/lib/currencies";
import styles from "../../admin.module.css";

type MovementRequest = {
  id: string;
  type: string;
  amount: string;
  currency: string;
  reason: string;
  createdAt: string;
  customerName: string;
  accountType: string;
  accountNumberLastFour: string;
  destination: {
    name: string;
    accountType: string;
    accountNumberLastFour: string;
  } | null;
  branchName: string | null;
  staffName: string | null;
  staffEmail: string | null;
  requestedByName: string | null;
};

type Branch = { id: string; name: string; currency: string };
type Staff = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  branchCashAccount: Branch;
};

export default function MoneyMovementsDashboard() {
  const router = useRouter();
  const [requests, setRequests] = useState<MovementRequest[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [inviteBranchId, setInviteBranchId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    const [movementResponse, staffResponse] = await Promise.all([
      fetch("/api/admin/money-movements", { cache: "no-store" }),
      fetch("/api/admin/branch-staff", { cache: "no-store" }),
    ]);
    if (movementResponse.status === 401 || staffResponse.status === 401) {
      router.replace("/admin/login");
      return;
    }

    const [movementResult, staffResult] = (await Promise.all([
      movementResponse.json(),
      staffResponse.json(),
    ])) as [
      { requests?: MovementRequest[]; error?: string },
      { branches?: Branch[]; staff?: Staff[]; error?: string },
    ];
    if (!movementResponse.ok) {
      throw new Error(movementResult.error ?? "Could not load money movement requests.");
    }
    if (!staffResponse.ok) {
      throw new Error(staffResult.error ?? "Could not load branch staff.");
    }

    setRequests(movementResult.requests ?? []);
    setBranches(staffResult.branches ?? []);
    setStaff(staffResult.staff ?? []);
    setInviteBranchId((current) =>
      (staffResult.branches ?? []).some((branch) => branch.id === current)
        ? current
        : (staffResult.branches?.[0]?.id ?? ""),
    );
    setError("");
  }, [router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      load()
        .catch((loadError: unknown) => {
          if (active) {
            setError(
              loadError instanceof Error
                ? loadError.message
                : "Could not load money movement requests.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    refresh();
    return () => {
      active = false;
    };
  }, [load]);

  async function reviewRequest(requestId: string, decision: "APPROVE" | "REJECT") {
    const reviewReason = reviewNotes[requestId]?.trim() ?? "";
    if (decision === "REJECT" && reviewReason.length < 8) {
      setError("Enter a rejection reason of at least 8 characters.");
      return;
    }

    setBusyId(requestId);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/money-movements/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reviewReason }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not review this request.");
      }

      setMessage(
        decision === "APPROVE"
          ? "Request approved and ledger entries posted."
          : "Request rejected. No balances changed.",
      );
      try {
        await load();
      } catch {
        setError("Request reviewed, but the pending list could not be refreshed.");
      }
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : "Could not review this request.",
      );
    } finally {
      setBusyId("");
    }
  }

  async function inviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviting(true);
    setError("");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/admin/branch-staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          firstName: form.get("firstName"),
          lastName: form.get("lastName"),
          branchCashAccountId: inviteBranchId,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not invite branch staff.");
      }

      formElement.reset();
      setMessage("Invitation sent. The staff member must set a password and enroll MFA.");
      try {
        await load();
      } catch {
        setError("Invitation sent, but the staff list could not be refreshed.");
      }
    } catch (inviteError) {
      setError(
        inviteError instanceof Error
          ? inviteError.message
          : "Could not invite branch staff.",
      );
    } finally {
      setInviting(false);
    }
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Operations</p>
          <h1>Money movement approvals</h1>
          <p>Review internal wallet transfers and branch counter requests.</p>
        </div>
        <span className={styles.readOnlyNotice}>Balances change only after approval</span>
      </div>

      {error && <p className={styles.errorState} role="alert">{error}</p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}

      <section aria-labelledby="requests-heading" className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2 id="requests-heading">Pending requests</h2>
            <p>{requests.length} requests awaiting review</p>
          </div>
        </div>
        {loading ? (
          <p className={styles.emptyState}>Loading requests...</p>
        ) : requests.length === 0 ? (
          <p className={styles.emptyState}>There are no pending money movement requests.</p>
        ) : (
          <div className={styles.fundingList}>
            {requests.map((movement) => (
              <article className={styles.fundingCard} key={movement.id}>
                <div className={styles.fundingHeading}>
                  <div>
                    <strong>{movement.type.replaceAll("_", " ").toLowerCase()}</strong>
                    <span>
                      {formatMoney(Number(movement.amount), movement.currency)} ·{" "}
                      {formatDate(movement.createdAt)}
                    </span>
                  </div>
                  <span>Ref {movement.id.slice(0, 8).toUpperCase()}</span>
                </div>
                <div className={styles.fundingEntry}>
                  <span>
                    {movement.customerName} · {movement.accountType.toLowerCase()} account
                    ending {movement.accountNumberLastFour}
                  </span>
                  {movement.destination ? (
                    <span>
                      To {movement.destination.name} ·{" "}
                      {movement.destination.accountType.toLowerCase()} ending{" "}
                      {movement.destination.accountNumberLastFour}
                    </span>
                  ) : (
                    <span>
                      {movement.branchName} · requested by {movement.staffName}
                      {movement.staffEmail ? ` (${movement.staffEmail})` : ""}
                    </span>
                  )}
                  <span>{movement.reason}</span>
                </div>
                <label className={styles.loginField}>
                  <span>Review note (required to reject)</span>
                  <input
                    maxLength={500}
                    onChange={(event) =>
                      setReviewNotes((current) => ({
                        ...current,
                        [movement.id]: event.target.value,
                      }))
                    }
                    value={reviewNotes[movement.id] ?? ""}
                  />
                </label>
                <div className={styles.rowActions}>
                  <button
                    className={styles.primaryButton}
                    disabled={busyId === movement.id}
                    onClick={() => void reviewRequest(movement.id, "APPROVE")}
                    type="button"
                  >
                    {busyId === movement.id ? "Processing..." : "Approve"}
                  </button>
                  <button
                    className={styles.dangerButton}
                    disabled={busyId === movement.id}
                    onClick={() => void reviewRequest(movement.id, "REJECT")}
                    type="button"
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="invite-heading" className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2 id="invite-heading">Invite branch staff</h2>
            <p>Staff invitations are scoped to one branch and require MFA enrollment.</p>
          </div>
        </div>
        {branches.length === 0 ? (
          <p className={styles.emptyState}>Create a branch cash account before inviting staff.</p>
        ) : (
          <form className={styles.profileForm} onSubmit={(event) => void inviteStaff(event)}>
            <label className={styles.loginField}>
              <span>First name</span>
              <input autoComplete="given-name" maxLength={100} name="firstName" required />
            </label>
            <label className={styles.loginField}>
              <span>Last name</span>
              <input autoComplete="family-name" maxLength={100} name="lastName" required />
            </label>
            <label className={styles.loginField}>
              <span>Email</span>
              <input autoComplete="email" maxLength={254} name="email" required type="email" />
            </label>
            <label className={styles.loginField}>
              <span>Branch</span>
              <select
                onChange={(event) => setInviteBranchId(event.target.value)}
                required
                value={inviteBranchId}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} · {branch.currency}
                  </option>
                ))}
              </select>
            </label>
            <button className={styles.primaryButton} disabled={inviting} type="submit">
              {inviting ? "Sending invitation..." : "Invite staff"}
            </button>
          </form>
        )}
        {staff.length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Staff member</th>
                  <th>Branch</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.userId}>
                    <td>
                      <strong>{member.firstName} {member.lastName}</strong>
                      <span>{member.email}</span>
                    </td>
                    <td>{member.branchCashAccount.name}</td>
                    <td>{member.isActive ? "Active" : "Disabled"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function formatMoney(value: number, currency: string) {
  return formatCurrencyAmount(value, currency);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
