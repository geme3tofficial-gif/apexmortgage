import Image from "next/image";

export default function PaymentCard({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      aria-label="Surecrest Bank debit card, shown from the front and back."
      className={`payment-card ${className}`}
      role="img"
    >
      <Image
        alt=""
        aria-hidden="true"
        className="payment-card-thumb payment-card-thumb-front"
        height={220}
        src="/images/home/card-hand-grip.svg"
        width={140}
      />
      <Image
        alt=""
        aria-hidden="true"
        className="payment-card-thumb payment-card-thumb-back"
        height={220}
        src="/images/home/card-hand-back.svg"
        width={140}
      />
      <div className="payment-card-inner">
        <div className="payment-card-face payment-card-front">
          <div className="payment-card-header">
            <Image
              alt=""
              className="payment-card-emblem"
              height={48}
              src="/images/surecrest-emblem.png"
              width={86}
            />
            <span className="payment-card-debit">DEBIT</span>
          </div>
          <div aria-hidden="true" className="payment-card-chip-row">
            <span className="payment-card-contactless">)))</span>
            <span className="payment-card-chip" />
          </div>
          <span className="payment-card-number">
            •••• &nbsp; •••• &nbsp; •••• &nbsp; 4829
          </span>
        </div>
        <div aria-hidden="true" className="payment-card-face payment-card-back">
          <span className="payment-card-back-stripe" />
          <div className="payment-card-signature-row">
            <span className="payment-card-signature">JAMIE R••••</span>
            <span className="payment-card-cvv">CVV <strong>•••</strong></span>
          </div>
          <div className="payment-card-back-number">
            <strong>•••• &nbsp; •••• &nbsp; •••• &nbsp; 4829</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
