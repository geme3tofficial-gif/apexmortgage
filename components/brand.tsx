import Link from "next/link";
import UiIcon from "./ui-icon";

export default function Brand({
  light = false,
}: {
  light?: boolean;
}) {
  return (
    <Link
      aria-label="Apex Mortgage home"
      className={`brand${light ? " brand-light" : ""}`}
      href="/"
    >
      <span className="brand-word">
        <span className="brand-name">
          APEX<span aria-hidden="true" className="brand-chevron">›</span>
        </span>
        <span className="brand-caption">
          <UiIcon name="star-half" size={11} />
          Mortgage Finance
        </span>
      </span>
    </Link>
  );
}
