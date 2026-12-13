import Image from "next/image";

export default function PaymentCard({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      aria-label="Surecrest Bank debit card"
      className={`payment-card ${className}`}
      role="img"
    >
      <span className="payment-card-brand">
        <Image
          alt=""
          className="payment-card-emblem"
          height={48}
          src="/images/surecrest-emblem.png"
          width={86}
        />
      </span>
      <span className="payment-card-debit">DEBIT</span>
      <span aria-hidden="true" className="payment-card-chip" />
      <span aria-hidden="true" className="payment-card-contactless">
        )))
      </span>
      <span className="payment-card-number">
        •••• &nbsp; •••• &nbsp; •••• &nbsp; ••••
      </span>
      <span className="payment-card-footer">SURECREST BANK</span>
    </div>
  );
}
