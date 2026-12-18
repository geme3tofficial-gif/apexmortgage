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
  rail: "ACH" | "WIRE" | "SWIFT" | null;
  externalRecipient: {
    name: string;
    rail: "ACH" | "WIRE" | "SWIFT" | null;
    bankName: string | null;
    country: string | null;
    accountType: string;
    accountNumber: string | null;
    accountNumberLastFour: string;
    routingNumber: string | null;
    routingNumberLastFour: string | null;
    iban: string | null;
    swiftBic: string | null;
    bankAddress: string | null;
    recipientAddress: string | null;
  } | null;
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

type ApprovalFilter = "ALL" | "BRANCH" | "WALLET" | "ACH" | "WIRE" | "SWIFT";

const approvalFilters: Array<{ value: ApprovalFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "BRANCH", label: "Branch counter" },
  { value: "WALLET", label: "Wallet" },
  { value: "ACH", label: "ACH" },
  { value: "WIRE", label: "Wire" },
  { value: "SWIFT", label: "SWIFT" },
];

export default function MoneyMovementsDashboard() {
  const router = useRouter();
  const [requests, setRequests] = useState<MovementRequest[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [inviteBranchId, setInviteBranchId] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("ALL");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [inviting, setInviting] = useState(false);
  const filteredRequests = requests.filter((movement) => {
    if (approvalFilter === "ALL") return true;
    if (approvalFilter === "BRANCH") return movement.type.startsWith("COUNTER_");
    if (approvalFilter === "WALLET") {
      return movement.type === "WALLET_TRANSFER" && !movement.rail;
    }
    return movement.rail === approvalFilter;
  });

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

  async function reviewRequest(requestId: string, decision: "APPROVE" | "REJECT" | "SUSPEND") {
    const reviewReason = reviewNotes[requestId]?.trim() ?? "";
    const movement = requests.find((request) => request.id === requestId);
    if (
      (decision === "REJECT" || decision === "SUSPEND" || movement?.rail) &&
      reviewReason.length < 8
    ) {
      setError(
        movement?.rail
          ? "External transfers require a bank payment reference of at least 8 characters to confirm, or a rejection reason."
          : "Enter a rejection reason of at least 8 characters.",
      );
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
      const responseText = await response.text();
      let result: { error?: string; externalTransferStatus?: string } = {};
      if (responseText) {
        try {
          result = JSON.parse(responseText) as typeof result;
        } catch {
          throw new Error(
            response.status
              ? `The review request failed (HTTP ${response.status}) and returned no valid response.`
              : "The review request returned no valid response.",
          );
        }
      } else {
        throw new Error(
          `The review request failed (HTTP ${response.status}) with an empty response.`,
        );
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not review this request.");
      }

      setMessage(
        movement?.rail && decision === "APPROVE"
          ? `External transfer confirmed with the bank reference. The reserved debit is recorded.`
          : movement?.rail
            ? "External transfer request rejected and reserved funds refunded to the user's account."
            : decision === "APPROVE"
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
          <p>Review internal and external transfers plus branch counter requests.</p>
        </div>
        <span className={styles.readOnlyNotice}>Balances change only after approval</span>
      </div>

      {error && <p className={styles.errorState} role="alert">{error}</p>}
      {message && <p className={styles.successMessage} role="status">{message}</p>}

      <section aria-labelledby="requests-heading" className={styles.panel}>
        <div className={styles.panelHeading}>
          <div>
            <h2 id="requests-heading">Pending requests</h2>
            <p>
              {filteredRequests.length} shown · {requests.length} requests awaiting review
            </p>
          </div>
        </div>
        <div aria-label="Filter requests by transfer type" className={styles.approvalFilters} role="group">
          {approvalFilters.map((filter) => (
            <button
              aria-pressed={approvalFilter === filter.value}
              className={styles.approvalFilter}
              key={filter.value}
              onClick={() => setApprovalFilter(filter.value)}
              type="button"
            >
              {filter.label}
            </button>
          ))}
        </div>
        {loading ? (
          <p className={styles.emptyState}>Loading requests...</p>
        ) : filteredRequests.length === 0 ? (
          <p className={styles.emptyState}>
            {requests.length === 0
              ? "There are no pending money movement requests."
              : "There are no pending requests in this category."}
          </p>
        ) : (
          <div className={styles.fundingList}>
            {filteredRequests.map((movement) => (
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
                  ) : movement.externalRecipient ? (
                    <span>
                      To {movement.externalRecipient.name} · {movement.rail} ·{" "}
                      {movement.externalRecipient.bankName ?? "External bank"}
                      {movement.externalRecipient.country
                        ? ` · ${movement.externalRecipient.country}`
                        : ""}
                    </span>
                  ) : (
                    <span>
                      {movement.branchName ?? "Branch"} · requested by{" "}
                      {movement.staffName ?? movement.requestedByName ?? "staff"}
                      {movement.staffEmail ? ` (${movement.staffEmail})` : ""}
                    </span>
                  )}
                  <span>{movement.reason}</span>
                  {movement.externalRecipient && (
                    <>
                      <p className={styles.readOnlyNotice}>
                        Funds are reserved. This app does not connect to ACH, wire, or SWIFT.
                        Complete the payment in your bank platform first; confirm here only
                        once you have the bank reference. Rejecting returns the reserved funds.
                      </p>
                      <details className={styles.externalRecipientDetails}>
                        <summary>
                          {movement.externalRecipient.rail} beneficiary bank instructions
                        </summary>
                        <dl>
                          <dt>Recipient</dt>
                          <dd>{movement.externalRecipient.name}</dd>
                          <dt>Bank</dt>
                          <dd>
                            {movement.externalRecipient.bankName} · {movement.externalRecipient.country}
                          </dd>
                          {movement.externalRecipient.accountNumber && (
                            <>
                              <dt>Account number</dt>
                              <dd>{movement.externalRecipient.accountNumber}</dd>
                            </>
                          )}
                          {movement.externalRecipient.iban && (
                            <>
                              <dt>IBAN</dt>
                              <dd>{movement.externalRecipient.iban}</dd>
                            </>
                          )}
                          {movement.externalRecipient.routingNumber && (
                            <>
                              <dt>Routing number</dt>
                              <dd>{movement.externalRecipient.routingNumber}</dd>
                            </>
                          )}
                          {movement.externalRecipient.swiftBic && (
                            <>
                              <dt>SWIFT/BIC</dt>
                              <dd>{movement.externalRecipient.swiftBic}</dd>
                            </>
                          )}
                          {movement.externalRecipient.bankAddress && (
                            <>
                              <dt>Bank address</dt>
                              <dd>{movement.externalRecipient.bankAddress}</dd>
                            </>
                          )}
                          {movement.externalRecipient.recipientAddress && (
                            <>
                              <dt>Recipient address</dt>
                              <dd>{movement.externalRecipient.recipientAddress}</dd>
                            </>
                          )}
                          {movement.rail !== "SWIFT" && (
                            <>
                              <dt>Account type</dt>
                              <dd>{movement.externalRecipient.accountType.toLowerCase()}</dd>
                            </>
                          )}
                        </dl>
                      </details>
                    </>
                  )}
                </div>
                <label className={styles.loginField}>
                  <span>
                    {movement.rail
                      ? "Bank payment reference (required to confirm; reject with a reason)"
                      : "Review note (required to reject)"}
                  </span>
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
                    {busyId === movement.id
                      ? "Processing..."
                      : movement.rail
                        ? "Confirm external payment"
                        : "Approve"}
                  </button>
                  <button
                    className={styles.dangerButton}
                    disabled={busyId === movement.id}
                    onClick={() => void reviewRequest(movement.id, "REJECT")}
                    type="button"
                  >
                    Reject
                  </button>
                 {movement.rail && (
                   <button
                     className={styles.secondaryButton}
                     disabled={busyId === movement.id}
                     onClick={() => void reviewRequest(movement.id, "SUSPEND")}
                     type="button"
                   >
                     Suspend
                   </button>
                 )}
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
