import Link from "next/link";
import Brand from "./brand";
import MobileMenu from "./mobile-menu";
import UiIcon from "./ui-icon";
import ThemeToggle from "./theme-toggle";

const navigation = [
  { href: "/accounts", label: "Accounts" },
  { href: "/credit-cards", label: "Credit Cards" },
  { href: "/lending", label: "Loans" },
  { href: "/smart-advice", label: "International Banking" },
  { href: "/investment", label: "Investments" },
  { href: "/insurance", label: "Insurance" },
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
          <ThemeToggle />
          <Link className="button button-outline" href="/login">
            <UiIcon name="lock" size={14} />
            Log in
          </Link>
          <Link className="button button-primary" href="/contactus">
            <UiIcon name="support" size={16} />
            Get Support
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
