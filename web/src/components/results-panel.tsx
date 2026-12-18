import type {
  CostEngineLeverSavings,
  CostEngineResult,
} from "@/lib/domain/cost-engine";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const savingsRows: Array<{
  key: keyof Omit<CostEngineLeverSavings, "total">;
  label: string;
}> = [
  { key: "downgrade", label: "Model downgrade" },
  { key: "caching", label: "Prompt caching" },
  { key: "batch", label: "Batch processing" },
  { key: "routing", label: "Easy-task routing" },
];

type ResultsPanelProps = {
  result: CostEngineResult;
};

function LeverChart({ result }: ResultsPanelProps) {
  const baseline = result.totals.baselineMonthlyCost;

  return (
    <figure className="lever-chart" tabIndex={0}>
      <svg
        aria-labelledby="lever-chart-title lever-chart-description"
        role="img"
        viewBox="0 0 640 205"
      >
        <title id="lever-chart-title">Modeled monthly savings by lever</title>
        <desc id="lever-chart-description">
          Each bar shows one non-overlapping cost reduction compared with the
          baseline. Meterline committed-capacity pricing is not included.
        </desc>
        {savingsRows.map((row, index) => {
          const amount = result.totals.savingsByLever[row.key];
          const width =
            baseline > 0 ? Math.max(0, Math.min(330, (amount / baseline) * 330)) : 0;
          const y = 28 + index * 42;
          return (
            <g key={row.key}>
              <text className="chart-label" x="0" y={y + 15}>
                {row.label}
              </text>
              <rect
                className="chart-track"
                height="17"
                rx="3"
                width="330"
                x="185"
                y={y}
              />
              <rect
                className="chart-bar"
                height="17"
                rx="3"
                width={width}
                x="185"
                y={y}
              />
              <text className="chart-value" x="530" y={y + 15}>
                {currency.format(amount)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        Modeled savings are sequential and non-overlapping. The separate
        committed-capacity scenario is shown below.
      </figcaption>
    </figure>
  );
}

function SavingsTable({ result }: ResultsPanelProps) {
  return (
    <table className="results-table">
      <caption>Monthly savings by lever — table alternative to the chart</caption>
      <thead>
        <tr>
          <th scope="col">Lever</th>
          <th scope="col">Modeled monthly savings</th>
        </tr>
      </thead>
      <tbody>
        {savingsRows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td>{currency.format(result.totals.savingsByLever[row.key])}</td>
          </tr>
        ))}
        <tr className="results-table-total">
          <th scope="row">Total modeled savings</th>
          <td>{currency.format(result.totals.savingsByLever.total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function ModelComparison({
  result,
  lineIndex,
}: {
  result: CostEngineResult["lines"][number];
  lineIndex: number;
}) {
  return (
    <div
      aria-label={`Top eligible model options for workload line ${lineIndex + 1}`}
      className="comparison-table-wrap"
      role="region"
      tabIndex={0}
    >
      <table className="results-table comparison-table">
        <caption>Top eligible model options for workload line {lineIndex + 1}</caption>
        <thead>
          <tr>
            <th scope="col">Model</th>
            <th scope="col">Quality tier</th>
            <th scope="col">Model-only monthly cost before levers</th>
            <th scope="col">Evidence</th>
          </tr>
        </thead>
        <tbody>
          {result.topOptions.map((option) => (
            <tr key={`${option.providerId}/${option.modelId}`}>
              <th scope="row">
                {option.displayName}
                <span className="table-subtext">{option.providerId}</span>
              </th>
              <td>{option.qualityTier}</td>
              <td>{currency.format(option.monthlyCost)}</td>
              <td>
                <a href={option.priceSourceUrl} rel="noreferrer" target="_blank">
                  Price source · {option.priceCheckedAt}
                </a>
                <a href={option.evidenceUrl} rel="noreferrer" target="_blank">
                  Tier evidence
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkloadLine({ result, index }: { result: CostEngineResult["lines"][number]; index: number }) {
  return (
    <article className="result-line">
      <div className="result-line-heading">
        <div>
          <p className="eyebrow">WORKLOAD LINE {index + 1}</p>
          <h3>{result.taskType.replaceAll("_", " ")}</h3>
        </div>
        <span className="quality-chip">{result.qualityRequirement.replaceAll("_", " ")}</span>
      </div>

      <div className="result-model-pair">
        <p>
          <span>Current model</span>
          <strong>{result.baselineModel.displayName}</strong>
        </p>
        <p>
          <span>Selected model after quality gating</span>
          <strong>{result.selectedModel.displayName}</strong>
        </p>
      </div>

      <table className="results-table stage-table">
        <caption>Monthly cost progression for workload line {index + 1}</caption>
        <tbody>
          <tr>
            <th scope="row">Baseline</th>
            <td>{currency.format(result.stages.baseline)}</td>
          </tr>
          <tr>
            <th scope="row">After model downgrade</th>
            <td>{currency.format(result.stages.afterDowngrade)}</td>
          </tr>
          <tr>
            <th scope="row">After caching</th>
            <td>{currency.format(result.stages.afterCaching)}</td>
          </tr>
          <tr>
            <th scope="row">After batch</th>
            <td>{currency.format(result.stages.afterBatch)}</td>
          </tr>
          <tr>
            <th scope="row">After routing</th>
            <td>{currency.format(result.stages.afterRouting)}</td>
          </tr>
          <tr className="results-table-total">
            <th scope="row">Line savings</th>
            <td>{currency.format(result.savings.total)}</td>
          </tr>
        </tbody>
      </table>

      <ModelComparison result={result} lineIndex={index} />

      <details className="provider-rules">
        <summary>Provider cache and batch rules used for this line</summary>
        <dl>
          <dt>Cache</dt>
          <dd>
            {result.providerRules.cacheNote}{" "}
            <a
              href={result.providerRules.cacheSourceUrl}
              rel="noreferrer"
              target="_blank"
            >
              Source · {result.providerRules.cacheCheckedAt}
            </a>
          </dd>
          <dt>Batch</dt>
          <dd>
            {result.providerRules.batchNote}{" "}
            <a
              href={result.providerRules.batchSourceUrl}
              rel="noreferrer"
              target="_blank"
            >
              Source · {result.providerRules.batchCheckedAt}
            </a>
          </dd>
        </dl>
      </details>
    </article>
  );
}

export function ResultsPanel({ result }: ResultsPanelProps) {
  const { totals, assumptions } = result;
  const belowMinimumSpend = totals.baselineMonthlyCost < 50;
  const highSpend = totals.baselineMonthlyCost > 1_000;

  return (
    <section aria-labelledby="results-title" className="results-panel" id="results">
      <div className="results-heading">
        <div>
          <p className="eyebrow">DETERMINISTIC WORKLOAD ESTIMATE</p>
          <h2 id="results-title">Your cost, with the reasoning in view.</h2>
        </div>
        <p className="results-provenance">
          Catalog checked {result.catalogCheckedAt}. Prices and quality evidence
          are linked in each comparison.
        </p>
      </div>

      <div className="results-summary">
        <article className="summary-card">
          <span>Current modeled monthly cost</span>
          <strong>{currency.format(totals.baselineMonthlyCost)}</strong>
          <small>Based on the selected current models and usage.</small>
        </article>
        <article className="summary-card summary-card-primary">
          <span>After modeled levers</span>
          <strong>{currency.format(totals.optimizedMonthlyCost)}</strong>
          <small>Only quality-eligible, supported levers are applied.</small>
        </article>
        <article className="summary-card">
          <span>Potential modeled monthly savings</span>
          <strong>{currency.format(totals.totalModeledSavings)}</strong>
          <small>Not guaranteed; validate the assumptions for your workload.</small>
        </article>
      </div>

      <p className="annualized-note">
        Annualized modeled savings:{" "}
        <strong>{currency.format(totals.annualizedModeledSavings)}</strong>{" "}
        if this monthly workload stays consistent for 12 months.
      </p>

      {belowMinimumSpend && (
        <aside className="threshold-card threshold-low">
          <div>
            <p className="eyebrow">LOW-SPEND WORKLOAD</p>
            <h3>Your modeled current spend is under $50 per month.</h3>
            <p>
              Savings may be modest at this volume; the estimate does not
              promise that every lever is available or worthwhile.
            </p>
          </div>
          <div className="price-alert-placeholder">
            <label htmlFor="price-alert-email">Price-drop alerts</label>
            <input
              autoComplete="email"
              disabled
              id="price-alert-email"
              placeholder="Email signup not live yet"
              type="email"
            />
            <p>
              Signup is not connected in this preview. No email is collected or
              saved.
            </p>
          </div>
        </aside>
      )}

      {highSpend && (
        <aside className="threshold-card threshold-high">
          <div>
            <p className="eyebrow">METERLINE WORKLOAD REVIEW</p>
            <h3>Your current modeled spend is over $1,000 per month.</h3>
            <p>
              A guided review can help validate model fit, routing, and
              operational trade-offs before you change production traffic.
            </p>
          </div>
          <div className="meterline-cta-action">
            <button className="button button-primary" disabled type="button">
              Request a Meterline review
            </button>
            <p>Contact requests are not connected in this preview.</p>
          </div>
        </aside>
      )}

      <section aria-labelledby="lever-title" className="results-section">
        <div className="results-section-heading">
          <p className="eyebrow">SAVINGS BY LEVER</p>
          <h3 id="lever-title">Where the modeled reduction comes from</h3>
        </div>
        <div className="lever-chart-wrap">
          <LeverChart result={result} />
          <SavingsTable result={result} />
        </div>
      </section>

      <section aria-labelledby="assumptions-title" className="assumptions-panel">
        <div className="results-section-heading">
          <p className="eyebrow">ASSUMPTIONS, NOT GUARANTEES</p>
          <h3 id="assumptions-title">What this estimate assumes</h3>
        </div>
        <ul>
          <li>
            <strong>Lever order:</strong> {assumptions.leverOrder.join(" → ")}.
          </li>
          <li>
            <strong>Easy-task routing:</strong> {assumptions.routingShareBasis}
          </li>
          <li>
            <strong>Cache:</strong> {assumptions.cacheWarmup}
          </li>
          <li>
            <strong>Cache and batch:</strong> {assumptions.cacheBatchPolicy}
          </li>
        </ul>
        <div className="capacity-scenario">
          <div>
            <p className="eyebrow">SEPARATE METERLINE SCENARIO</p>
            <h4>Illustrative committed-capacity pricing</h4>
            <p>
              Not included in the modeled savings above; flat assumption, not a
              provider quote.
            </p>
          </div>
          <div>
            <span>Scenario monthly cost</span>
            <strong>{currency.format(totals.committedCapacityMonthlyCost)}</strong>
          </div>
          <div>
            <span>Separate scenario savings</span>
            <strong>{currency.format(totals.committedCapacitySavings)}</strong>
          </div>
          <p className="capacity-assumption">
            Assumed discount: {assumptions.meterlineCommittedCapacityDiscount * 100}%.
          </p>
        </div>
      </section>

      <section aria-labelledby="line-results-title" className="results-section">
        <div className="results-section-heading">
          <p className="eyebrow">LINE-BY-LINE DETAIL</p>
          <h3 id="line-results-title">Compare models and verify the source</h3>
        </div>
        <div className="result-lines">
          {result.lines.map((line, index) => (
            <WorkloadLine index={index} key={line.lineId} result={line} />
          ))}
        </div>
      </section>
    </section>
  );
}
