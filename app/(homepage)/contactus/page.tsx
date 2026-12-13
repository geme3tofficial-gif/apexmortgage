import Link from "next/link";

export default function ContactPage() {
  return (
    <>
      <section className="content-hero">
        <div className="page-width">
          <span className="eyebrow">We’re here to help</span>
          <h1>Let’s talk about what comes next.</h1>
          <p>
            Tell us what you need and connect with our banking team for clear,
            personal support.
          </p>
          <div className="hero-actions" style={{ justifyContent: "center" }}>
            <Link className="button button-primary" href="/register">
              Get started
            </Link>
            <Link className="button button-outline" href="/accounts">
              Explore accounts
            </Link>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="page-width content-cards">
          <article className="content-card">
            <span className="step-number">01</span>
            <h2>Everyday banking</h2>
            <p>Get help with accounts, cards, and managing your money.</p>
          </article>
          <article className="content-card">
            <span className="step-number">02</span>
            <h2>Online account support</h2>
            <p>
              Sign in to your account or create one to get started with Surecrest Bank.
            </p>
            <Link className="text-link" href="/login">
              Visit sign in <span aria-hidden="true">→</span>
            </Link>
          </article>
          <article className="content-card">
            <span className="step-number">03</span>
            <h2>International banking</h2>
            <p>
              Ask our team about cross-border payments, currency, and banking
              while travelling.
            </p>
            <Link className="text-link" href="/smart-advice">
              Explore international banking <span aria-hidden="true">→</span>
            </Link>
          </article>
        </div>
      </section>
    </>
  );
}