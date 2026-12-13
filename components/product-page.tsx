import Image from "next/image";
import Link from "next/link";

type ProductPageId =
  | "about"
  | "accounts"
  | "credit-cards"
  | "insurance"
  | "investment"
  | "lending"
  | "mortgages"
  | "savings"
  | "smart-advice"
  | "ways-to-finance";

type PageItem = {
  title: string;
  description: string;
  image?: string;
  alt?: string;
  icon?: string;
  href?: string;
  linkLabel?: string;
};

type ProductSection =
  | {
      kind: "cards";
      eyebrow?: string;
      title: string;
      description?: string;
      columns?: 2 | 3 | 4;
      items: PageItem[];
    }
  | {
      kind: "split";
      eyebrow?: string;
      title: string;
      description: string;
      image: string;
      alt: string;
      bullets?: string[];
      href?: string;
      linkLabel?: string;
      reverse?: boolean;
    }
  | {
      kind: "faq";
      title: string;
      description?: string;
      items: { question: string; answer: string }[];
    }
  | {
      kind: "callout";
      title: string;
      description: string;
      linkLabel: string;
      href: string;
    };

type ProductPageContent = {
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  sections: ProductSection[];
};

const productPages: Record<ProductPageId, ProductPageContent> = {
  about: {
    eyebrow: "About Surecrest Bank",
    title: "Banking built around people",
    description:
      "We bring secure everyday and international banking together with thoughtful support for every financial goal.",
    image: "/images/products/about-story.png",
    imageAlt: "Surecrest Bank team members working together",
    sections: [
      {
        kind: "split",
        eyebrow: "Our story",
        title: "A more personal way to bank",
        description:
          "Our team brings care, clear information, and practical advice to the everyday and international banking decisions that matter to you.",
        image: "/images/products/about-story.png",
        alt: "Colleagues sharing ideas around a table",
        bullets: [
          "Advice that starts with listening",
          "Clear next steps, without the jargon",
          "Support shaped around your priorities",
        ],
        href: "/contactus",
        linkLabel: "Meet the Surecrest Bank team",
      },
      {
        kind: "cards",
        eyebrow: "What guides us",
        title: "The way we work",
        columns: 3,
        items: [
          {
            title: "People first",
            description:
              "We take time to understand your priorities and what financial confidence means to you.",
            icon: "01",
          },
          {
            title: "Clear advice",
            description:
              "We explain choices and trade-offs in a way that helps you decide.",
            icon: "02",
          },
          {
            title: "Here for the long run",
            description:
              "We stay connected as your banking needs, goals, and questions change.",
            icon: "03",
          },
        ],
      },
      {
        kind: "callout",
        title: "Let’s talk about what matters to you.",
        description:
          "Connect with our team for practical guidance on your next step.",
        linkLabel: "Get in touch",
        href: "/contactus",
      },
    ],
  },
  accounts: {
    eyebrow: "Everyday and international banking",
    title: "A trusted account for every day and across borders",
    description:
      "Manage everyday finances, explore international services, and get support wherever life takes you.",
    image: "/images/products/accounts-hero.png",
    imageAlt: "A family spending time together at home",
    sections: [
      {
        kind: "cards",
        eyebrow: "Bank with confidence",
        title: "Do more with your account",
        description:
          "Stay on top of everyday banking with useful tools and support when you need it.",
        columns: 3,
        items: [
          {
            title: "Manage it online",
            description:
              "Check in on your accounts and take care of routine tasks from wherever you are.",
            image: "/images/products/accounts-digital.png",
            alt: "A customer using a laptop to manage finances",
            href: "/login",
            linkLabel: "Sign on",
          },
          {
            title: "Support when you need it",
            description:
              "Get answers from a real person when a question needs a conversation.",
            image: "/images/products/accounts-service.png",
            alt: "A customer speaking with a financial specialist",
            href: "/contactus",
            linkLabel: "Talk with us",
          },
          {
            title: "Make room for goals",
            description:
              "Build a regular savings habit with a plan that feels manageable.",
            image: "/images/products/accounts-family.png",
            alt: "A parent and child enjoying time at home",
            href: "/savings",
            linkLabel: "Explore savings",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Small steps add up",
        title: "Build healthier money habits",
        description:
          "Simple check-ins can help you understand your spending, make steady progress, and feel more prepared for what comes next.",
        image: "/images/products/accounts-habits.png",
        alt: "A person planning a household budget",
        bullets: [
          "Set a goal that feels achievable",
          "Review your progress regularly",
          "Adjust your plan as life changes",
        ],
        href: "/smart-advice",
        linkLabel: "Find practical guidance",
      },
      {
        kind: "cards",
        eyebrow: "Explore account options",
        title: "Accounts for everyday and international banking",
        columns: 3,
        items: [
          {
            title: "Surecrest Everyday Account",
            description:
              "A practical account for regular deposits, purchases, and bill payments.",
            icon: "A",
            href: "/contactus",
            linkLabel: "Ask about this account",
          },
          {
            title: "Surecrest Savings Account",
            description:
              "Keep your savings plan organized as you work toward a future goal.",
            icon: "S",
            href: "/savings",
            linkLabel: "Explore savings",
          },
          {
            title: "International banking support",
            description:
              "Ask about international transfers, currency conversion, and banking while travelling.",
            icon: "↗",
            href: "/smart-advice",
            linkLabel: "Explore international banking",
          },
        ],
      },
      {
        kind: "faq",
        title: "Questions about everyday accounts?",
        items: [
          {
            question: "How do I choose an account?",
            answer:
              "Start with how you plan to use it, the services you value, and the support you may need. Our team can help you compare options.",
          },
          {
            question: "Can I manage my account online?",
            answer:
              "Online access is available for routine account tasks. Sign on or contact us if you need help getting started.",
          },
        ],
      },
    ],
  },
  "credit-cards": {
    eyebrow: "Credit cards",
    title: "A card for the way you live",
    description:
      "Compare card features and choose an option that supports your everyday purchases, travel plans, and spending goals.",
    image: "/images/products/credit-cards-hero.png",
    imageAlt: "A customer using a payment card while shopping",
    sections: [
      {
        kind: "cards",
        eyebrow: "Start with what matters",
        title: "What are you looking for in a card?",
        columns: 4,
        items: [
          {
            title: "Everyday value",
            description:
              "Look for features that make sense for your regular purchases.",
            icon: "$",
          },
          {
            title: "Travel plans",
            description:
              "Explore options that can support the way you like to travel.",
            icon: "↗",
          },
          {
            title: "Flexible payments",
            description:
              "Understand payment features and plan around your budget.",
            icon: "◷",
          },
          {
            title: "Build credit",
            description:
              "Learn how responsible use can help strengthen your credit history.",
            icon: "✓",
          },
        ],
      },
      {
        kind: "cards",
        eyebrow: "Surecrest card options",
        title: "Explore cards for different priorities",
        description:
          "Compare the features, fees, and eligibility details before you apply.",
        columns: 3,
        items: [
          {
            title: "Surecrest Everyday",
            description:
              "A straightforward option for regular purchases and monthly expenses.",
            icon: "AE",
            href: "/contactus",
            linkLabel: "Learn about this card",
          },
          {
            title: "Surecrest Travel",
            description:
              "Features designed for people who like to plan a trip or two.",
            icon: "AT",
            href: "/contactus",
            linkLabel: "Learn about this card",
          },
          {
            title: "Surecrest Cash Back",
            description:
              "Explore a card built around everyday spending and rewards.",
            icon: "AC",
            href: "/contactus",
            linkLabel: "Learn about this card",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Spend with confidence",
        title: "Understand your card before you use it",
        description:
          "Get familiar with statements, due dates, and payment choices so your card fits into a plan you can manage.",
        image: "/images/products/credit-cards-calendar.png",
        alt: "A calendar used to plan payments",
        href: "/smart-advice",
        linkLabel: "Explore helpful advice",
      },
      {
        kind: "faq",
        title: "Credit card questions",
        items: [
          {
            question: "How can I compare credit cards?",
            answer:
              "Compare the annual fee, interest rates, rewards, insurance coverage, and eligibility requirements against how you expect to use the card.",
          },
          {
            question: "How can I manage my card?",
            answer:
              "Sign on to review your account, or contact our team for help understanding your card features and payment options.",
          },
        ],
      },
    ],
  },
  insurance: {
    eyebrow: "Insurance",
    title: "Protection for the people and plans that matter",
    description:
      "Explore ways to prepare for the unexpected and get guidance on protection that fits your needs.",
    image: "/images/products/insurance-hero.png",
    imageAlt: "A family enjoying a day together outdoors",
    sections: [
      {
        kind: "split",
        eyebrow: "Plan with confidence",
        title: "A little preparation can make a difference",
        description:
          "The right questions can help you understand what protection may be available and how it fits alongside your home and financial plans.",
        image: "/images/products/insurance-family.png",
        alt: "A family relaxing together at home",
        bullets: [
          "Consider who depends on your income",
          "Review your home and household needs",
          "Ask about coverage, exclusions, and costs",
        ],
        href: "/contactus",
        linkLabel: "Talk with a specialist",
      },
      {
        kind: "cards",
        eyebrow: "Explore protection",
        title: "Start with the coverage you want to understand",
        columns: 3,
        items: [
          {
            title: "Life protection",
            description:
              "Learn about options that may help support loved ones if circumstances change.",
            icon: "L",
            href: "/contactus",
            linkLabel: "Ask about life coverage",
          },
          {
            title: "Home protection",
            description:
              "Explore ways to help safeguard your home and the plans built around it.",
            icon: "H",
            href: "/insurance",
            linkLabel: "Explore protection",
          },
          {
            title: "Personal guidance",
            description:
              "Talk through your questions with someone who can help explain the choices.",
            icon: "A",
            href: "/contactus",
            linkLabel: "Connect with Surecrest Bank",
          },
        ],
      },
      {
        kind: "faq",
        title: "Insurance questions",
        items: [
          {
            question: "How do I know what coverage I need?",
            answer:
              "Your needs depend on your household, finances, and goals. A specialist can help you understand possible options and their limitations.",
          },
          {
            question: "Can I review my coverage later?",
            answer:
              "It can be useful to revisit your protection as your circumstances change. Contact us to discuss questions about your plan.",
          },
        ],
      },
    ],
  },
  investment: {
    eyebrow: "Investments",
    title: "Make a plan for the future you’re building",
    description:
      "Explore practical ways to learn about investing and get support as you think about your longer-term goals.",
    image: "/images/products/investments-hero.png",
    imageAlt: "A person reviewing a financial plan",
    sections: [
      {
        kind: "cards",
        eyebrow: "Plan for success",
        title: "Start with the goal in mind",
        columns: 3,
        items: [
          {
            title: "Set your timeline",
            description:
              "Think about when you may need the money and how your goals could change.",
            icon: "01",
          },
          {
            title: "Understand your comfort level",
            description:
              "Learn how different investment choices can involve different levels of risk.",
            icon: "02",
          },
          {
            title: "Review your approach",
            description:
              "Check in on your plan when your priorities or circumstances change.",
            icon: "03",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Guidance that grows with you",
        title: "Build a plan at your own pace",
        description:
          "Good planning begins with clear information. Explore the questions to ask and connect with a specialist when you are ready.",
        image: "/images/products/investments-planning.png",
        alt: "An illustration about building a financial plan",
        bullets: [
          "Learn about different investment approaches",
          "Consider your goals and time horizon",
          "Get help understanding the trade-offs",
        ],
        href: "/contactus",
        linkLabel: "Talk with our team",
      },
      {
        kind: "faq",
        title: "Investment questions",
        items: [
          {
            question: "Where should I start?",
            answer:
              "Begin with your goals, time horizon, and comfort with risk. A financial professional can help you consider relevant options.",
          },
          {
            question: "How often should I review a plan?",
            answer:
              "Review your plan when your goals or circumstances change, and check periodically that it still reflects your priorities.",
          },
        ],
      },
    ],
  },
  lending: {
    eyebrow: "Loans and lines of credit",
    title: "Borrow with a plan",
    description:
      "Explore borrowing options for a major purchase, home project, or other milestone, with support to help you compare the choices.",
    image: "/images/products/lending-hero.png",
    imageAlt: "A family planning their next steps together",
    sections: [
      {
        kind: "cards",
        eyebrow: "Start with your goal",
        title: "What would you like to do?",
        columns: 3,
        items: [
          {
            title: "Bring balances together",
            description:
              "Learn about options for organizing multiple payments.",
            icon: "↔",
            href: "/contactus",
            linkLabel: "Explore options",
          },
          {
            title: "Buy a vehicle",
            description:
              "Plan for a purchase and understand the cost of borrowing.",
            icon: "→",
            href: "/contactus",
            linkLabel: "Explore options",
          },
          {
            title: "Pay for education",
            description:
              "Review possible ways to plan for education expenses.",
            icon: "A",
            href: "/contactus",
            linkLabel: "Explore options",
          },
          {
            title: "Renovate your home",
            description:
              "Consider financing that can help move a home project forward.",
            icon: "H",
            href: "/lending",
            linkLabel: "Explore options",
          },
          {
            title: "Plan for a contribution",
            description:
              "Talk through borrowing options for a financial goal.",
            icon: "$",
            href: "/contactus",
            linkLabel: "Explore options",
          },
          {
            title: "Something else",
            description:
              "Tell us what you are planning and we can help you find a starting point.",
            icon: "…",
            href: "/contactus",
            linkLabel: "Talk with us",
          },
        ],
      },
      {
        kind: "cards",
        eyebrow: "Here to help",
        title: "Understand the details before you decide",
        columns: 3,
        items: [
          {
            title: "Loans or lines of credit?",
            description:
              "Learn how repayment and access can differ between borrowing options.",
            image: "/images/products/lending-differences.png",
            alt: "A couple reviewing their financial options",
          },
          {
            title: "Talk to a specialist",
            description:
              "Bring your questions and discuss what may suit your situation.",
            image: "/images/products/lending-centre.png",
            alt: "A customer speaking with a lending specialist",
            href: "/contactus",
            linkLabel: "Get in touch",
          },
          {
            title: "Estimate your payments",
            description:
              "Use a calculator to explore how borrowing amounts and terms affect payments.",
            image: "/images/products/lending-calculators.png",
            alt: "A person using a calculator to plan a budget",
          },
        ],
      },
      {
        kind: "faq",
        title: "Borrowing questions",
        items: [
          {
            question: "How much could I borrow?",
            answer:
              "The amount depends on your finances, the type of borrowing, and an assessment of your application. Contact us to discuss your situation.",
          },
          {
            question: "What should I compare?",
            answer:
              "Consider the interest rate, fees, repayment schedule, flexibility, and the total cost over time.",
          },
        ],
      },
    ],
  },
  mortgages: {
    eyebrow: "Mortgage options",
    title: "Feel at home with a mortgage that fits",
    description:
      "From a first home to a new beginning, get clear guidance and mortgage options shaped around your plans.",
    image: "/images/mortgage/mortgage-hero.png",
    imageAlt: "A homeowner celebrating with her new house",
    sections: [
      {
        kind: "cards",
        eyebrow: "Make your next move",
        title: "What would you like to do?",
        columns: 3,
        items: [
          {
            title: "Buy a home",
            description:
              "Explore the steps and questions to consider as you prepare to buy.",
            icon: "⌂",
            href: "/register",
            linkLabel: "Get started",
          },
          {
            title: "Renew your mortgage",
            description:
              "Review your options early and understand what may change at renewal.",
            icon: "↻",
            href: "/contactus",
            linkLabel: "Talk with us",
          },
          {
            title: "Use home equity",
            description:
              "Learn how your home equity may support a project or other goal.",
            icon: "＋",
            href: "/lending",
            linkLabel: "Explore lending",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Guidance at every step",
        title: "Find a mortgage that feels right for you",
        description:
          "Fixed and variable options work differently. We can help you understand payment choices, terms, and the trade-offs that matter to your plans.",
        image: "/images/mortgage/new-home.png",
        alt: "A home ready for a new chapter",
        bullets: [
          "Compare payment options",
          "Understand rates and terms",
          "Plan for the next milestone",
        ],
        href: "/contactus",
        linkLabel: "Get personalized advice",
      },
      {
        kind: "cards",
        eyebrow: "Mortgage basics",
        title: "Understand your options",
        columns: 3,
        items: [
          {
            title: "Fixed rate",
            description:
              "A consistent rate during your term can make payments easier to plan.",
            icon: "—",
          },
          {
            title: "Variable rate",
            description:
              "A rate that can change over time may suit some plans and comfort levels.",
            icon: "↗",
          },
          {
            title: "Home equity",
            description:
              "Explore borrowing choices that use the value built in your home.",
            icon: "⌂",
            href: "/lending",
            linkLabel: "Explore lending",
          },
        ],
      },
      {
        kind: "faq",
        title: "Mortgage questions",
        items: [
          {
            question: "How do I choose a mortgage term?",
            answer:
              "Consider your plans, payment preferences, and how comfortable you are with changes at renewal. A specialist can explain the trade-offs.",
          },
          {
            question: "Can I ask questions before applying?",
            answer:
              "Yes. Contact our team to discuss your goals and questions before deciding what to do next.",
          },
          {
            question: "When should I think about renewing?",
            answer:
              "Starting early gives you time to review your current mortgage and compare the options available to you.",
          },
        ],
      },
    ],
  },
  savings: {
    eyebrow: "Savings",
    title: "Make room for what’s next",
    description:
      "Set money aside for a goal, build a steady habit, and get support choosing a savings approach that works for you.",
    image: "/images/products/savings-hero.png",
    imageAlt: "A person using a phone to review a savings goal",
    sections: [
      {
        kind: "split",
        eyebrow: "Save toward a goal",
        title: "Small deposits can move you forward",
        description:
          "Whether you are preparing for a home, a renovation, or a rainy day, a regular savings plan can help you make progress at a pace that feels right.",
        image: "/images/products/savings-goals.png",
        alt: "A savings jar representing progress toward a goal",
        bullets: [
          "Choose a goal and a timeline",
          "Make a contribution schedule",
          "Review your progress as you go",
        ],
        href: "/contactus",
        linkLabel: "Talk about a savings plan",
      },
      {
        kind: "cards",
        eyebrow: "Explore your options",
        title: "Savings choices for different goals",
        columns: 2,
        items: [
          {
            title: "Surecrest Savings Account",
            description:
              "A straightforward place to organize money for a future goal.",
            icon: "S",
            href: "/contactus",
            linkLabel: "Ask about this account",
          },
          {
            title: "Surecrest Goal Saver",
            description:
              "Keep a dedicated savings goal in view as you build your plan.",
            icon: "G",
            href: "/contactus",
            linkLabel: "Ask about this account",
          },
        ],
      },
      {
        kind: "callout",
        title: "A plan should work for your life.",
        description:
          "Connect with our team to talk through savings options and everyday banking.",
        linkLabel: "Get in touch",
        href: "/contactus",
      },
      {
        kind: "faq",
        title: "Savings questions",
        items: [
          {
            question: "How much should I try to save?",
            answer:
              "Start with an amount that fits your budget. You can adjust your plan as your circumstances change.",
          },
          {
            question: "Can I save for more than one goal?",
            answer:
              "Many people find it helpful to separate goals and track progress independently. Ask us about ways to organize your savings.",
          },
        ],
      },
    ],
  },
  "smart-advice": {
    eyebrow: "International banking",
    title: "Bank with confidence across borders",
    description:
      "Find clear guidance about cross-border payments, currency, and managing your money while travelling or living abroad.",
    image: "/images/products/smart-advice-hero.png",
    imageAlt: "A family discussing their financial plans",
    sections: [
      {
        kind: "cards",
        eyebrow: "Explore international banking",
        title: "Manage money across borders",
        description:
          "Understand the services, costs, and security considerations that come with international banking.",
        columns: 3,
        items: [
          {
            title: "Send money internationally",
            description:
              "Understand transfer methods, fees, and timing for payments abroad.",
            icon: "↗",
            href: "/accounts",
            linkLabel: "Explore accounts",
          },
          {
            title: "Understand currency exchange",
            description:
              "Learn how exchange rates and conversion fees can affect your plans.",
            icon: "¤",
            href: "/contactus",
            linkLabel: "Talk to our team",
          },
          {
            title: "Bank securely while travelling",
            description:
              "Find practical ways to protect your accounts and keep track of your money abroad.",
            icon: "✓",
            href: "/accounts",
            linkLabel: "Explore accounts",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Featured guidance",
        title: "Protect your information from common scams",
        description:
          "Pause before sharing personal details, check unexpected requests carefully, and contact your financial institution through a trusted channel if something feels unusual.",
        image: "/images/home/fraud-protection-img.png",
        alt: "Illustration about protecting personal financial information",
        href: "/contactus",
        linkLabel: "Get help from Surecrest Bank",
        reverse: true,
      },
      {
        kind: "faq",
        title: "Planning questions",
        items: [
          {
            question: "Where can I start if I feel overwhelmed?",
            answer:
              "Choose one near-term goal, gather the information you need, and ask questions before making a decision.",
          },
          {
            question: "Can I speak to someone about my options?",
            answer:
              "Yes. Our team can help you understand the choices relevant to your plans.",
          },
        ],
      },
    ],
  },
  "ways-to-finance": {
    eyebrow: "Ways to finance",
    title: "Manage your money on your schedule",
    description:
      "Explore convenient ways to stay connected with your finances and get help when you need it.",
    image: "/images/products/ways-to-finance-hero.png",
    imageAlt: "A family using mobile banking while at home",
    sections: [
      {
        kind: "split",
        eyebrow: "Stay connected",
        title: "Finance from wherever life takes you",
        description:
          "Use digital tools to check in on your accounts and handle everyday tasks, whether you are at home or on the move.",
        image: "/images/products/ways-to-finance-access.png",
        alt: "A customer accessing financial services online",
        bullets: [
          "Sign on to review your account",
          "Keep track of important activity",
          "Find support when you need it",
        ],
        href: "/login",
        linkLabel: "Sign on to Surecrest Bank",
      },
      {
        kind: "cards",
        eyebrow: "Choose how to connect",
        title: "Tools for your day-to-day",
        columns: 3,
        items: [
          {
            title: "Online access",
            description:
              "Manage routine tasks with secure access from a web browser.",
            icon: "↗",
            href: "/login",
            linkLabel: "Sign on",
          },
          {
            title: "Personal support",
            description:
              "Connect with our team when you would rather talk things through.",
            icon: "◷",
            href: "/contactus",
            linkLabel: "Contact us",
          },
          {
            title: "Plan ahead",
            description:
              "Use helpful information to prepare for your next financial step.",
            icon: "✓",
            href: "/smart-advice",
            linkLabel: "Explore advice",
          },
        ],
      },
      {
        kind: "split",
        eyebrow: "Your security matters",
        title: "Keep your information protected",
        description:
          "Use strong, unique passwords and avoid sharing sign-on details. If a message or request feels unexpected, contact us through a trusted channel.",
        image: "/images/products/ways-to-finance-security.png",
        alt: "A security shield representing protected account access",
        href: "/contactus",
        linkLabel: "Learn about account support",
        reverse: true,
      },
      {
        kind: "faq",
        title: "Ways to finance questions",
        items: [
          {
            question: "How do I access my account online?",
            answer:
              "Use the sign-on link to reach your account. Contact our team if you need help with access.",
          },
          {
            question: "What should I do if I notice unusual activity?",
            answer:
              "Contact us promptly using the support details on this site and avoid responding to unexpected requests for account information.",
          },
        ],
      },
    ],
  },
};

function PageSectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="template-section-heading">
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

function CardsSection({
  section,
}: {
  section: Extract<ProductSection, { kind: "cards" }>;
}) {
  return (
    <section className="template-section">
      <div className="page-width">
        <PageSectionHeading
          description={section.description}
          eyebrow={section.eyebrow}
          title={section.title}
        />
        <div className={`template-card-grid template-columns-${section.columns ?? 3}`}>
          {section.items.map((item) => (
            <article className="template-card" key={item.title}>
              {item.image ? (
                <Image
                  alt={item.alt ?? ""}
                  className="template-card-image"
                  height={230}
                  sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 33vw"
                  src={item.image}
                  width={420}
                />
              ) : (
                <span aria-hidden="true" className="template-card-icon">
                  {item.icon ?? "›"}
                </span>
              )}
              <div className="template-card-copy">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                {item.href && (
                  <Link className="text-link" href={item.href}>
                    {item.linkLabel ?? "Learn more"}{" "}
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function SplitSection({
  section,
}: {
  section: Extract<ProductSection, { kind: "split" }>;
}) {
  return (
    <section
      className={`template-section template-section-muted${section.reverse ? " template-split-reverse" : ""}`}
    >
      <div className="page-width template-split">
        <div className="template-split-copy">
          <PageSectionHeading
            description={section.description}
            eyebrow={section.eyebrow}
            title={section.title}
          />
          {section.bullets && (
            <ul className="check-list">
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          )}
          {section.href && (
            <Link className="text-link" href={section.href}>
              {section.linkLabel ?? "Learn more"}{" "}
              <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        <Image
          alt={section.alt}
          className="template-split-image"
          height={490}
          sizes="(max-width: 820px) 100vw, 50vw"
          src={section.image}
          width={700}
        />
      </div>
    </section>
  );
}

function FaqSection({
  section,
}: {
  section: Extract<ProductSection, { kind: "faq" }>;
}) {
  return (
    <section className="template-section template-section-muted">
      <div className="page-width">
        <PageSectionHeading
          description={section.description}
          title={section.title}
        />
        <div className="faq-list">
          {section.items.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function ProductPage({ page }: { page: ProductPageId }) {
  const content = productPages[page];

  return (
    <>
      <section className="template-hero">
        <div className="page-width template-hero-inner">
          <div className="template-hero-copy">
            <span className="eyebrow">{content.eyebrow}</span>
            <h1>{content.title}</h1>
            <p>{content.description}</p>
            <div className="hero-actions">
              <Link className="button button-light" href="/register">
                Get started
              </Link>
              <Link className="template-hero-secondary" href="/contactus">
                Talk to our team
              </Link>
            </div>
          </div>
          <div className="template-hero-art">
            <Image
              alt={content.imageAlt}
              height={520}
              priority
              sizes="(max-width: 820px) 100vw, 50vw"
              src={content.image}
              width={760}
            />
          </div>
        </div>
      </section>
      {content.sections.map((section, index) => {
        if (section.kind === "cards") {
          return <CardsSection key={`${section.title}-${index}`} section={section} />;
        }
        if (section.kind === "split") {
          return <SplitSection key={`${section.title}-${index}`} section={section} />;
        }
        if (section.kind === "faq") {
          return <FaqSection key={`${section.title}-${index}`} section={section} />;
        }
        return (
          <section className="template-section" key={`${section.title}-${index}`}>
            <div className="page-width template-cta">
              <div>
                <h2>{section.title}</h2>
                <p>{section.description}</p>
              </div>
              <Link className="button button-light" href={section.href}>
                {section.linkLabel}
              </Link>
            </div>
          </section>
        );
      })}
    </>
  );
}
