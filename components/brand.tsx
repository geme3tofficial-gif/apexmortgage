import Image from "next/image";
import Link from "next/link";

export default function Brand({
  light = false,
}: {
  light?: boolean;
}) {
  return (
    <Link
      aria-label="Surecrest Bank home"
      className={`brand${light ? " brand-light" : ""}`}
      href="/"
    >
      <Image
        alt=""
        className="brand-emblem"
        height={34}
        src="/images/surecrest-emblem.png"
        width={60}
      />
      <span className="brand-word">
        <span className="brand-name">SURECREST</span>
        <span className="brand-caption">BANK</span>
      </span>
    </Link>
  );
}
