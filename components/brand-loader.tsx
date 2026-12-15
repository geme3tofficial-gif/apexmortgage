import Image from "next/image";

export default function BrandLoader() {
  return (
    <div aria-hidden="true" className="brand-loader">
      <span className="brand-loader-mark">
        <span className="brand-loader-ring" />
        <Image
          alt=""
          className="brand-loader-emblem"
          height={30}
          loading="eager"
          src="/images/surecrest-emblem.png"
          width={52}
        />
      </span>
      <span className="brand-loader-name">
        Surecrest <strong>Bank</strong>
      </span>
    </div>
  );
}
