import Link from "next/link";
import Brand from "./brand";

const footerGroups = [
  {
    title: "Explore",
    links: [
      ["Mortgages", "/mortgages"],
      ["Accounts", "/accounts"],
      ["Lending", "/lending"],
      ["Investments", "/investment"],
    ],
  },
  {
    title: "Plan ahead",
    links: [
      ["Ways to finance", "/ways-to-finance"],
      ["Smart advice", "/smart-advice"],
      ["Savings", "/savings"],
      ["Insurance", "/insurance"],
    ],
  },
  {
    title: "We're here",
    links: [
      ["About Apex", "/about"],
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
            Thoughtful mortgage guidance, built around the place you want to
            call home.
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
        <span>© Apex Mortgage. All rights reserved.</span>
        <span>Clear guidance. Confident decisions.</span>
      </div>
    </footer>
  );
}
