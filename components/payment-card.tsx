export default function PaymentCard({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      aria-label="Apex debit card"
      className={`payment-card ${className}`}
      role="img"
    >
      <span className="payment-card-brand">
        APEX<span aria-hidden="true">›</span>
      </span>
      <span className="payment-card-debit">DEBIT</span>
      <span aria-hidden="true" className="payment-card-chip" />
      <span aria-hidden="true" className="payment-card-contactless">
        )))
      </span>
      <span className="payment-card-number">
        •••• &nbsp; •••• &nbsp; •••• &nbsp; ••••
      </span>
      <span className="payment-card-footer">APEX MORTGAGE</span>
    </div>
  );
}
