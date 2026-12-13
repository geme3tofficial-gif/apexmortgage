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
            <div className="payment-card-brand">
              <Image
                alt=""
                className="payment-card-emblem"
                height={30}
                src="/images/surecrest-emblem.png"
                width={54}
              />
              <span className="payment-card-bank-name">Surecrest Bank</span>
            </div>
            <span className="payment-card-debit">DEBIT</span>
          </div>
          <div aria-hidden="true" className="payment-card-chip-row">
            <span className="payment-card-chip" />
            <span className="payment-card-contactless">)))</span>
          </div>
          <div className="payment-card-bottom-row">
            <span className="payment-card-number">•••• &nbsp; 4829</span>
            <div className="payment-card-footer">
              <div aria-hidden="true" className="payment-card-network-lockup">
                <Image
                  alt=""
                  className="payment-card-network-image"
                  height={64}
                  src="/images/card network pic/mastercard no-bg.png"
                  width={80}
                />
                <span className="payment-card-network-name">MASTERCARD</span>
              </div>
            </div>
          </div>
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
