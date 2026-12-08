import Link from "next/link";
import Brand from "./brand";
import MobileMenu from "./mobile-menu";
import UiIcon from "./ui-icon";

const navigation = [
  { href: "/accounts", label: "Accounts" },
  { href: "/credit-cards", label: "Credit Cards" },
  { href: "/mortgages", label: "Mortgages" },
  { href: "/lending", label: "Lending" },
  { href: "/investment", label: "Investments" },
  { href: "/insurance", label: "Insurance" },
  { href: "/ways-to-finance", label: "Ways to Finance" },
  { href: "/smart-advice", label: "Smart Advice" },
  { href: "/savings", label: "Savings" },
];

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="utility-bar">
        <div className="page-width utility-inner">
          <nav aria-label="Audience" className="utility-tabs">
            <Link aria-current="page" className="active" href="/">
              Personal
            </Link>
            <Link href="/about">Business</Link>
            <Link href="/about">Commercial</Link>
            <Link href="/investment">Wealth</Link>
            <Link href="/about">About</Link>
          </nav>
        </div>
      </div>
      <div className="page-width header-main">
        <MobileMenu items={navigation} />
        <Brand />
        <Link
          aria-label="Search products and financial guidance"
          className="header-search"
          href="/smart-advice"
        >
          <span>Search</span>
          <span aria-hidden="true" className="search-glyph">
            ⌕
          </span>
        </Link>
        <div className="header-actions">
          <Link className="button button-outline" href="/login">
            <UiIcon name="lock" size={14} />
            Log in <span aria-hidden="true">↗</span>
          </Link>
          <Link className="button button-primary" href="/contactus">
            <UiIcon name="support" size={16} />
            Get Support <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
      <nav aria-label="Products" className="product-nav">
        <div className="page-width product-links">
          {navigation.map((item) => (
            <Link href={item.href} key={item.href}>
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
