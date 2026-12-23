import { outsideRegister } from "./search";

// The thresholds are in Annex II of Regulation (EC) No 166/2006, column 1a, releases to air:
// 100,000 kg a year for NOx and 100 million kg a year for CO2. Checked on 23 December 2026 at
// legislation.gov.uk (version of 26 July 2019). See docs/company-check.md.
const REGULATION_URL = "https://eur-lex.europa.eu/eli/reg/2006/166/oj";
const PORTAL_URL = "https://industry.eea.europa.eu/";

/** Nothing matched. Says why a real site can be missing, and what to try. */
export function NotFound({ query }: { query: string }) {
  const outside = outsideRegister(query);
  return (
    <section className="check-none" aria-labelledby="check-none-title">
      <h2 id="check-none-title">No site found for &ldquo;{query}&rdquo;</h2>
      <p className="check-none-lead">
        {outside ?? "Looking for a site in the UK or Norway? Their figures in this register end in 2019 and 2017, so they are not in this search."}
      </p>
      <p className="check-none-lead">
        This does not mean it emits nothing. Only large industrial sites have to report.
      </p>
      <h3>A site has to report a gas when it does a listed activity and releases more than</h3>
      <dl className="check-limits">
        <div>
          <dt>
            NO<sub>x</sub> to air
          </dt>
          <dd>100 t a year</dd>
        </div>
        <div>
          <dt>
            CO<sub>2</sub> to air
          </dt>
          <dd>100,000 t a year</dd>
        </div>
      </dl>
      <p>
        Offices, shops, vehicles and smaller plants are not in the register. This search also leaves
        out sites that last reported these gases before 2022.
      </p>
      <h3>What to try</h3>
      <ul>
        <li>The city the site is in, or only the first part of the company&rsquo;s name.</li>
        <li>The name of the local company. The register lists the site, often not the parent company.</li>
        <li>
          The full register, with every pollutant and earlier years, at the{" "}
          <a className="page-link" href={PORTAL_URL} target="_blank" rel="noopener noreferrer">
            European Industrial Emissions Portal
          </a>
          .
        </li>
      </ul>
      <p className="check-none-source">
        Reporting limits:{" "}
        <a className="page-link" href={REGULATION_URL} target="_blank" rel="noopener noreferrer">
          Regulation (EC) No 166/2006, Annex II
        </a>
        .
      </p>
    </section>
  );
}
