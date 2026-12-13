import Link from "next/link";

const benefits = [
  {
    title: "Made for your plans",
    description:
      "Explore flexible options and find a path that fits where you are today and where you want to go.",
  },
  {
    title: "Clear from day one",
    description:
      "Get straightforward information, helpful next steps, and support when you need it.",
  },
  {
    title: "People in your corner",
    description:
      "Connect with a specialist who can help you move forward with confidence.",
  },
];

export default function ContentPage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <>
      <section className="content-hero">
        <div className="page-width">
          <span className="eyebrow">Surecrest Bank</span>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className="hero-actions" style={{ justifyContent: "center" }}>
            <Link className="button button-primary" href="/register">
              Get started
            </Link>
            <Link className="button button-outline" href="/contactus">
              Talk to our team
            </Link>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="page-width content-cards">
          {benefits.map((benefit, index) => (
            <article className="content-card" key={benefit.title}>
              <span className="step-number">{`0${index + 1}`}</span>
              <h2>{benefit.title}</h2>
              <p>{benefit.description}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
