import Link from "next/link";

export default function ContactPage() {
  return (
    <>
      <section className="content-hero">
        <div className="page-width">
          <span className="eyebrow">We’re here to help</span>
          <h1>Let’s talk about what comes next.</h1>
          <p>
            Tell us what you are planning and connect with a mortgage specialist
            for clear, personal guidance.
          </p>
          <div className="hero-actions" style={{ justifyContent: "center" }}>
            <Link className="button button-primary" href="/register">
              Get started
            </Link>
            <Link className="button button-outline" href="/mortgages">
              Explore mortgages
            </Link>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="page-width content-cards">
          <article className="content-card">
            <span className="step-number">01</span>
            <h2>Mortgage questions</h2>
            <p>Talk through buying, renewing, or financing your next move.</p>
          </article>
          <article className="content-card">
            <span className="step-number">02</span>
            <h2>Online account support</h2>
            <p>
              Sign in to your account or create one to get started with Apex.
            </p>
            <Link className="text-link" href="/login">
              Visit sign in <span aria-hidden="true">→</span>
            </Link>
          </article>
          <article className="content-card">
            <span className="step-number">03</span>
            <h2>Find your next step</h2>
            <p>
              Browse our mortgage options and learn more about the process.
            </p>
            <Link className="text-link" href="/mortgages">
              Explore mortgages <span aria-hidden="true">→</span>
            </Link>
          </article>
        </div>
      </section>
    </>
  );
}