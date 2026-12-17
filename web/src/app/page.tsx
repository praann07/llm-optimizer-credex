import { WorkloadForm } from "@/components/workload-form";

const principles = [
  {
    number: "01",
    title: "Ground every number",
    description:
      "Compare provider prices with their source and verification date in view.",
  },
  {
    number: "02",
    title: "Keep the math explainable",
    description:
      "See model fit, caching, batching, and routing as separate assumptions.",
  },
  {
    number: "03",
    title: "Stay in control",
    description:
      "Review any AI-drafted workload details before they are used in a calculation.",
  },
];

const workflow = [
  {
    number: "01",
    title: "Describe the workload",
    detail: "Volume, token sizes, and quality needs",
  },
  {
    number: "02",
    title: "Compare eligible models",
    detail: "Options grounded in task requirements",
  },
  {
    number: "03",
    title: "Inspect each lever",
    detail: "Assumptions shown, savings not stacked twice",
  },
];

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="arrow-icon"
      fill="none"
      viewBox="0 0 20 20"
    >
      <path d="M4.25 10h11.5m-4.75-4.75L15.75 10 11 14.75" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="page-shell" id="top">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <a aria-label="Meterline Cost Optimizer home" className="wordmark" href="#top">
          <span aria-hidden="true" className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span className="wordmark-copy">
            <strong>meterline</strong>
            <span>LLM COST OPTIMIZER</span>
          </span>
        </a>

        <nav aria-label="Main navigation" className="main-nav">
          <a href="#method">How it works</a>
          <a href="#principles">Our principles</a>
          <a href="#workload">Build workload</a>
          <a className="nav-status" href="#build-status">
            <span aria-hidden="true" className="status-dot" />
            Early build
          </a>
        </nav>
      </header>

      <main id="main">
        <section aria-labelledby="hero-title" className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span aria-hidden="true" className="eyebrow-mark" />
              COST CLARITY FOR THE AI STACK
            </p>
            <h1 id="hero-title">
              Get more from every <span>token.</span>
            </h1>
            <p className="hero-description">
              Understand what your LLM workload costs today, then explore
              practical ways to lower the bill without guessing at quality.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#workload">
                Build your workload
                <ArrowIcon />
              </a>
              <span className="hero-note">Manual-first. No account needed.</span>
            </div>
            <div aria-label="Product principles" className="hero-proof">
              <span>Deterministic cost math</span>
              <span>Visible assumptions</span>
              <span>AI only for intake</span>
            </div>
          </div>

          <aside aria-labelledby="workflow-title" className="workflow-card">
            <div className="card-topline">
              <span className="card-kicker">THE ANALYSIS FLOW</span>
              <span className="card-index">M / 01</span>
            </div>
            <h2 id="workflow-title">Clarity before change.</h2>
            <p className="workflow-intro">
              A cost decision should be easy to follow from workload to
              recommendation.
            </p>
            <ol className="workflow-list">
              {workflow.map((step) => (
                <li className="workflow-step" key={step.number}>
                  <span aria-hidden="true" className="step-number">
                    {step.number}
                  </span>
                  <span className="step-copy">
                    <strong>{step.title}</strong>
                    <span>{step.detail}</span>
                  </span>
                  <span aria-hidden="true" className="step-check">
                    +
                  </span>
                </li>
              ))}
            </ol>
            <div className="workflow-foot">
              <span aria-hidden="true" className="foot-spark">
                ✳
              </span>
              <p>Source-backed estimates. No black-box savings claims.</p>
            </div>
          </aside>
        </section>

        <section aria-labelledby="method-title" className="method-section" id="method">
          <div className="section-heading">
            <p className="eyebrow">A BETTER WAY TO EVALUATE SPEND</p>
            <h2 id="method-title">Know what changes the bill.</h2>
            <p>
              A useful estimate makes its reasoning visible, so you can decide
              which trade-offs make sense for your workload.
            </p>
          </div>

          <div className="principle-grid" id="principles">
            {principles.map((principle) => (
              <article className="principle-card" key={principle.number}>
                <span aria-hidden="true" className="principle-number">
                  {principle.number}
                </span>
                <h3>{principle.title}</h3>
                <p>{principle.description}</p>
              </article>
            ))}
          </div>
        </section>

        <WorkloadForm />
      </main>

      <footer className="site-footer" id="build-status">
        <span className="footer-brand">meterline / cost optimizer</span>
        <span className="footer-status">
          Early build <span aria-hidden="true">·</span> Manual input, optional
          AI intake, and deterministic cost engine
        </span>
      </footer>
    </div>
  );
}
