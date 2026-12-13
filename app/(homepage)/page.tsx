import Image from "next/image";
import Link from "next/link";
import AuthForm from "../../components/auth-form";
import InfoTicker from "../../components/info-ticker";
import LandingPageLoader from "../../components/landing-page-loader";
import PaymentCard from "../../components/payment-card";

const accountCards = [
  {
    eyebrow: "Everyday banking",
    title: "Everyday banking that fits your life",
    description:
      "Manage daily banking with secure tools and people ready to help.",
    image: "/images/home/personal-financing-img.png",
    alt: "A parent and child preparing food together at home",
    href: "/accounts",
  },
  {
    eyebrow: "Plan ahead",
    title: "Save with confidence",
    description:
      "Explore savings options to help you plan for what matters.",
    image: "/images/home/ways-to-pay-img.png",
    alt: "A customer using a phone to manage everyday finances",
    href: "/savings",
  },
];

const benefits = [
  "Banking choices for different goals",
  "Guidance in plain language",
  "A simple way to get started online",
  "Secure ways to manage your accounts",
  "Advice from people who listen",
  "Support when you need a next step",
];

const topics = [
  { title: "Everyday accounts", image: "surecrest-account.svg", href: "/accounts" },
  { title: "International banking", image: "surecrest-international.svg", href: "/smart-advice" },
  { title: "Personal loans", image: "surecrest-loans.svg", href: "/lending" },
  { title: "Build your savings", image: "surecrest-savings.svg", href: "/savings" },
  { title: "New to Canada", image: "surecrest-newcomer.svg", href: "/accounts" },
  { title: "Student finances", image: "surecrest-students.svg", href: "/accounts" },
  { title: "Cross-border planning", image: "surecrest-cross-border.svg", href: "/smart-advice" },
];

const currencies = [
  { code: "CAD", country: "Canada", symbol: "C$" },
  { code: "USD", country: "United States", symbol: "$" },
  { code: "EUR", country: "Eurozone", symbol: "€" },
  { code: "GBP", country: "United Kingdom", symbol: "£" },
  { code: "JPY", country: "Japan", symbol: "¥" },
  { code: "AUD", country: "Australia", symbol: "A$" },
];

export default function HomePage() {
  return (
    <>
      <LandingPageLoader />
      <InfoTicker />
      <section className="home-hero">
        <div className="page-width home-hero-inner">
          <div className="home-hero-message">
            <span className="sample-pill">
              <span aria-hidden="true">✦</span> Surecrest Bank
            </span>
            <h1>Your Trust. Our Commitment.</h1>
            <p>
              Banking with confidence starts with secure, simple ways to manage
              your money and a team that puts your plans first.
            </p>
            <Link className="button button-primary" href="/accounts">
              Explore banking
            </Link>
          </div>
          <div className="home-hero-visual">
            <PaymentCard className="home-debit-card" />
          </div>
          <aside aria-labelledby="home-signin-title" className="home-signin-card">
            <h2 id="home-signin-title">Sign in to online banking</h2>
            <p className="home-signin-intro">
              Pick up where you left off.
            </p>
            <AuthForm mode="login" submitLabel="Sign on" />
            <p className="security-note">
              <span aria-hidden="true">⌂</span> Your account access stays private
            </p>
          </aside>
        </div>
      </section>
      <section className="sample-section sample-section-gray">
        <div className="page-width">
          <div className="sample-section-heading">
            <p>Surecrest services</p>
            <h2>Everyday banking and international support</h2>
          </div>
          <div className="benefit-layout">
            <div>
              <ul className="benefit-grid">
                <li>
                  <span aria-hidden="true" className="benefit-icon">↗</span>
                  <span>Explore accounts for everyday deposits and payments</span>
                </li>
                <li>
                  <span aria-hidden="true" className="benefit-icon">◎</span>
                  <span>Ask about international transfers and currency conversion</span>
                </li>
                <li>
                  <span aria-hidden="true" className="benefit-icon">◷</span>
                  <span>Get guidance on banking while travelling</span>
                </li>
              </ul>
              <Link className="sample-link benefit-link" href="/accounts">
                Explore account services <span aria-hidden="true">›</span>
              </Link>
            </div>
            <aside className="quick-links-card">
              <h3>Need help choosing a service?</h3>
              <p>
                Our team can explain account options and guide you through
                international banking questions.
              </p>
              <Link className="button button-primary" href="/contactus">
                Talk to our team
              </Link>
            </aside>
          </div>
        </div>
      </section>
      <section className="sample-section international-currency-section">
        <div className="page-width">
          <div className="sample-section-heading">
            <p>International banking services</p>
            <h2>Supported currencies and exchange guidance</h2>
          </div>
          <p className="international-service-intro">
            Review supported currencies, then contact our team for information
            about exchange rates, conversion fees, transfer methods, and timing.
          </p>
          <div aria-label="Supported currencies" className="currency-grid">
            {currencies.map((currency, index) => (
              <div className="currency-card" key={currency.code}>
                <span aria-hidden="true" className={`currency-flag currency-flag-${index + 1}`}>
                  {currency.symbol}
                </span>
                <span className="currency-country">{currency.country}</span>
                <strong>{currency.code}</strong>
              </div>
            ))}
          </div>
          <Link className="sample-link" href="/smart-advice">
            Explore international banking <span aria-hidden="true">›</span>
          </Link>
        </div>
      </section>
      <section className="sample-section">
        <div className="page-width">
          <div className="sample-section-heading">
            <p>Welcome to Surecrest Bank</p>
            <h2>Banking for all the things you plan</h2>
          </div>
          <div className="account-grid">
            <article className="quick-links-card">
              <h3>Quick links</h3>
              <div className="quick-meet">
                <p><span aria-hidden="true">◷</span> Need to meet?</p>
                <Link className="button button-primary" href="/contactus">
                  Meet with us
                </Link>
                <span>Connect with our banking team</span>
              </div>
              <ul>
                <li><span aria-hidden="true">▣</span><Link href="/accounts">Explore accounts</Link></li>
                <li><span aria-hidden="true">⌂</span><Link href="/savings">Savings options</Link></li>
                <li><span aria-hidden="true">↻</span><Link href="/lending">Personal loans</Link></li>
                <li><span aria-hidden="true">◷</span><Link href="/contactus">Talk to an advisor</Link></li>
              </ul>
            </article>
            {accountCards.map((card) => (
              <article className="sample-image-card" key={card.title}>
                <Image
                  alt={card.alt}
                  height={219}
                  src={card.image}
                  width={388}
                />
                <div className="sample-image-card-body">
                  <span>{card.eyebrow}</span>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                  <Link className="sample-link" href={card.href}>
                    Explore <span aria-hidden="true">›</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sample-section sample-section-gray">
        <div className="page-width">
          <div className="sample-section-heading sample-section-heading-left">
            <h2>Why choose Surecrest Bank?</h2>
          </div>
          <div className="benefit-layout">
            <div>
              <ul className="benefit-grid">
                {benefits.map((benefit, index) => (
                  <li key={benefit}>
                    <span aria-hidden="true" className="benefit-icon">
                      {["⌂", "◷", "✓", "↗", "◎", "▣"][index]}
                    </span>
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
              <Link className="sample-link benefit-link" href="/smart-advice">
                Find more ways we can help <span aria-hidden="true">›</span>
              </Link>
            </div>
            <article className="sample-image-card benefit-card">
              <Image
                alt="A customer reviewing a plan at home"
                height={219}
                src="/images/home/financing-plan-img.png"
                width={387}
              />
              <div className="sample-image-card-body">
                <span>Support shaped around you</span>
                <h3>A plan for your priorities</h3>
                <p>
                  Get clear answers and practical guidance as you plan your next
                  move.
                </p>
                <Link className="sample-link" href="/about">
                  Learn about Surecrest Bank <span aria-hidden="true">›</span>
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section className="sample-section">
        <div className="page-width">
          <div className="sample-section-heading">
            <p>Here for what comes next</p>
            <h2>Everyday and international banking</h2>
          </div>
          <div className="needs-grid">
            <Link className="needs-card" href="/accounts">
              <Image
                alt="A family planning their finances"
                fill
                src="/images/home/personal-financing-img.png"
              />
              <span className="needs-card-overlay" />
              <span className="needs-card-copy">
                <strong>Everyday accounts</strong>
                <span>Bank with confidence at home or abroad</span>
              </span>
            </Link>
            <Link className="needs-card" href="/lending">
              <Image
                alt="A person comfortably managing everyday finances"
                fill
                src="/images/home/ways-to-pay-img.png"
              />
              <span className="needs-card-overlay" />
              <span className="needs-card-copy">
                <strong>Personal loans</strong>
                <span>Borrow for the plans that matter to you</span>
              </span>
            </Link>
            <Link className="needs-card" href="/savings">
              <Image
                alt="A person planning a financial goal"
                fill
                src="/images/home/financing-plan-img.png"
              />
              <span className="needs-card-overlay" />
              <span className="needs-card-copy">
                <strong>Savings &amp; planning</strong>
                <span>Make room for what matters</span>
              </span>
            </Link>
          </div>
        </div>
      </section>
      <section className="sample-section sample-section-gray">
        <div className="page-width">
          <div className="sample-section-heading">
            <p>Everyday financial tools</p>
            <h2>Credit options for real life</h2>
          </div>
          <div className="credit-spotlight">
            <PaymentCard className="credit-spotlight-card" />
            <div className="credit-spotlight-copy">
              <p>
                Explore borrowing options with the flexibility and support to
                fit your day-to-day plans.
              </p>
              <p>
                From travel to life’s milestones, get clear
                information before you decide.
              </p>
              <Link className="button button-primary" href="/credit-cards">
                Explore credit options
              </Link>
            </div>
          </div>
        </div>
      </section>
      <section className="sample-section">
        <div className="page-width">
          <div className="sample-section-heading">
            <h2>Looking for something specific?</h2>
          </div>
          <div className="topics-grid">
            {topics.map((topic) => (
              <Link className="topic-link" href={topic.href} key={topic.title}>
                <Image
                  alt=""
                  height={90}
                  src={`/images/home/${topic.image}`}
                  width={90}
                />
                <span>{topic.title}</span>
                <span aria-hidden="true" className="topic-chevron">›</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section className="sample-section sample-section-gray">
        <div className="page-width join-layout">
          <div className="join-copy">
            <p className="sample-kicker">Start your journey with us</p>
            <h2>An easier way to start banking</h2>
            <p>
              Begin online and get support from our team as you explore
              Surecrest Bank account options.
            </p>
            <ul className="join-benefits">
              <li><span>✓</span> Tell us what you are planning</li>
              <li><span>✓</span> Explore banking options that fit</li>
              <li><span>✓</span> Get help with your next steps</li>
            </ul>
            <Link className="button button-primary" href="/register">
              Create an account
            </Link>
          </div>
          <Image
            alt="A smiling financial advisor"
            className="join-person"
            height={577}
            src="/images/home/cta-img-person.png"
            width={524}
          />
        </div>
      </section>
      <section className="sample-section">
        <div className="page-width">
          <div className="sample-section-heading">
            <h2>Discover other ways we can help</h2>
          </div>
          <div className="discover-grid">
            <article className="sample-image-card">
              <Image
                alt="A secure and protected home"
                height={211}
                src="/images/home/fraud-protection-img.png"
                width={380}
              />
              <div className="sample-image-card-body">
                <span>Protect what matters</span>
                <h3>Home protection</h3>
                <p>Learn about ways to help safeguard your home and finances.</p>
                <Link className="sample-link" href="/insurance">
                  Learn more <span aria-hidden="true">›</span>
                </Link>
              </div>
            </article>
            <article className="sample-image-card">
              <Image
                alt="A person exploring investment choices"
                height={219}
                src="/images/home/man-investing-img.png"
                width={388}
              />
              <div className="sample-image-card-body">
                <span>Make a plan</span>
                <h3>Build your future</h3>
                <p>Find practical guidance for your long-term financial goals.</p>
                <Link className="sample-link" href="/investment">
                  Explore advice <span aria-hidden="true">›</span>
                </Link>
              </div>
            </article>
            <article className="sample-image-card">
              <Image
                alt="A person discussing a loan with an advisor"
                height={219}
                src="/images/home/woman-get-loan-help-img.png"
                width={379}
              />
              <div className="sample-image-card-body">
                <span>Talk it through</span>
                <h3>Get personal support</h3>
                <p>Connect with our team when you are ready to take a step.</p>
                <Link className="sample-link" href="/contactus">
                  Contact our team <span aria-hidden="true">›</span>
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section className="home-trust">
        <div className="page-width home-trust-inner">
          <span aria-hidden="true">⌂</span>
          <p>
            Banking with confidence.
          </p>
          <Link className="sample-link" href="/contactus">
            Talk to Surecrest Bank <span aria-hidden="true">›</span>
          </Link>
        </div>
      </section>
    </>
  );
}
