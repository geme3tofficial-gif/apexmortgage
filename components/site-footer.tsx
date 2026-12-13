import Link from "next/link";
import Brand from "./brand";

const footerGroups = [
  {
    title: "Explore",
    links: [
      ["Accounts", "/accounts"],
      ["Cards", "/credit-cards"],
      ["Loans", "/lending"],
      ["International banking", "/smart-advice"],
    ],
  },
  {
    title: "Plan ahead",
    links: [
      ["Ways to finance", "/ways-to-finance"],
      ["Savings", "/savings"],
      ["Investments", "/investment"],
      ["Insurance", "/insurance"],
      ["Smart advice", "/smart-advice"],
    ],
  },
  {
    title: "We're here",
    links: [
      ["About Surecrest Bank", "/about"],
      ["Contact us", "/contactus"],
      ["Sign in", "/login"],
      ["Create an account", "/register"],
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="page-width footer-main">
        <div className="footer-brand">
          <Brand light />
          <p>
            Secure, straightforward banking built around the people and plans
            that matter.
          </p>
        </div>
        {footerGroups.map((group) => (
          <div className="footer-column" key={group.title}>
            <h3>{group.title}</h3>
            <nav aria-label={group.title} className="footer-links">
              {group.links.map(([label, href]) => (
                <Link href={href} key={href}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        ))}
      </div>
      <div className="page-width footer-bottom">
        <span>© Surecrest Bank. All rights reserved.</span>
        <span>Your Trust. Our Commitment.</span>
      </div>
    </footer>
  );
}
