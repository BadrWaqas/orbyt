import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";

import { CONTACT_EMAIL } from "../app/credits";
import { hrefFor } from "../app/route";
import { SiteFooter } from "../app/SiteFooter";
import { useFindings } from "../data/findings";
import { useEarthScene, type EarthScene } from "../earth/scene";
import { cityName, countryName, formatTonnes } from "../data/format";
import { loadRegisterDetail, siteOf, sitePath } from "../data/register";
import type { RegisterDetail, RegisterSite } from "../data/register";
import type { Finding } from "../data/types";
import { tonnesText } from "./CheckPage";
import { Chem, Co2, Co2Note, Nox } from "./gas";
import { ReportSlot } from "./ReportSlot";
import { VERDICT_LABEL } from "../panels/VerdictBlock";
import { noCheckLabel, SatelliteSection } from "./SatelliteSection";
import { SiteLink } from "./SiteLink";
import { YearSeries } from "./YearSeries";

// One site's result page. It answers in a fixed order: what the site reported, what the satellite
// saw, what that means, and how to dispute it (PLAN.md 7.2). It needs one small file, not the
// whole index, so a shared link opens fast.

const REGISTER_URL =
  "https://www.eea.europa.eu/en/datahub/datahubitem-view/9405f714-8015-4b5b-a63c-280b82861b3d";
const REGISTER_NAME = "EEA Industrial Reporting database v16";
const LAST_YEAR = 2024; // the register release's latest reporting year, the end of the time axis

type Load = { status: "loading" | "error" | "missing" } | { status: "ready"; detail: RegisterDetail };

export function SitePage({ id }: { id: string | null }) {
  const [load, setLoad] = useState<Load>({ status: id ? "loading" : "missing" });
  const [attempt, setAttempt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!id) return;
    let current = true;
    setLoad({ status: "loading" });
    loadRegisterDetail(id)
      .then((detail) => current && setLoad(detail ? { status: "ready", detail } : { status: "missing" }))
      .catch(() => current && setLoad({ status: "error" }));
    return () => {
      current = false;
    };
  }, [id, attempt]);

  // The Earth behind the title turns to the site.
  const { lat = null, lon = null } = load.status === "ready" ? load.detail : {};
  useEarthScene(
    useMemo<EarthScene | null>(
      () => (lat === null || lon === null ? null : { layout: "corner", lat, lon, marked: { lat, lon } }),
      [lat, lon],
    ),
  );

  const name = load.status === "ready" ? load.detail.name : null;
  useEffect(() => {
    if (!name) return;
    document.title = `${name} | Orbyt Earth`;
    title.current?.focus({ preventScroll: true });
  }, [name]);

  return (
    <article className="page site-page">
      <div className="site-column">
        <p className="site-back">
          <SiteLink href="/check" className="text-button">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3L5 8l5 5" />
            </svg>
            Check another site
          </SiteLink>
        </p>
        {load.status === "loading" && (
          <div className="site-loading" role="status" aria-label="Loading the site">
            <div className="skeleton-block" />
            <div className="skeleton-block" />
            <div className="skeleton-block" />
          </div>
        )}
        {load.status === "error" && (
          <div className="notice" role="alert">
            <p className="notice-title">This site did not load</p>
            <p>Check your connection, then try again.</p>
            <button type="button" className="button-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        )}
        {load.status === "missing" && (
          <div className="notice">
            <h1 className="notice-title">There is no site at this address</h1>
            <p>
              The link may be incomplete, or the site may have left the register. Search for it by name or
              city.
            </p>
            <SiteLink href="/check" className="button-secondary">
              Check a company
            </SiteLink>
          </div>
        )}
        {load.status === "ready" && id && (
          <Result site={siteOf(id, load.detail)} detail={load.detail} title={title} />
        )}
        <SiteFooter />
      </div>
    </article>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section className="site-section" id={id}>
      <h2 tabIndex={id ? -1 : undefined}>{title}</h2>
      <div className="site-section-body">{children}</div>
    </section>
  );
}

interface ResultProps {
  site: RegisterSite;
  detail: RegisterDetail;
  title: React.RefObject<HTMLHeadingElement | null>;
}

function Result({ site, detail, title }: ResultProps) {
  const findings = useFindings();
  const finding: Finding | null =
    findings.status === "ready" ? (findings.data.findings.find((f) => f.subject.id === site.ph_id) ?? null) : null;
  // Only a site with a finding has to wait for the findings.
  const waiting = site.ph_id !== null && findings.status === "loading";
  const failed = site.ph_id !== null && findings.status === "error";
  const place = [cityName(site.city), countryName(site.country)].filter(Boolean).join(", ");
  const former = detail.names.filter((n) => n !== detail.register_name);

  return (
    <>
      <header className="site-head">
        <h1 ref={title} tabIndex={-1}>
          {site.name}
        </h1>
        <p className="site-place">{place}</p>
        {site.sector && <p className="site-sector">{site.sector}</p>}
        {detail.register_name !== site.name && (
          <p className="site-register-name">
            In the register: <span>{detail.register_name}</span>
          </p>
        )}
        {detail.register_name.startsWith("CONFIDENTIAL") && (
          <p className="site-register-name">The register withholds the name of this site.</p>
        )}
        {former.length > 0 && (
          <p className="site-register-name">
            Listed before as <span>{former.join("; ")}</span>
          </p>
        )}
        <p className="site-status">
          <a href="#satellite" onClick={showSatellite}>
            Satellite check: <strong>{waiting ? "loading" : failed ? "did not load" : statusOf(finding, detail)}</strong>
          </a>
        </p>
        <div className="site-actions">
          <CopyLink path={sitePath(site)} />
          <ReportSlot site={site} detail={detail} />
          {site.ph_id && (
            <SiteLink className="button-secondary" href={hrefFor("module", site.ph_id)}>
              Open on the globe
            </SiteLink>
          )}
        </div>
      </header>

      <Section title="What the site reported">
        <div className="site-gases">
          <Reported gas="nox" detail={detail} />
          <Reported gas="co2" detail={detail} />
        </div>
        <EveryYear detail={detail} />
        <p className="site-source">
          Source:{" "}
          <a className="page-link" href={REGISTER_URL} target="_blank" rel="noopener noreferrer">
            {REGISTER_NAME}
          </a>
          , register ID {detail.register_id}. The public files do not say whether a figure was measured,
          calculated or estimated.
        </p>
      </Section>

      <Section title="The satellite check" id="satellite">
        {waiting ? (
          <div className="site-loading" role="status" aria-label="Loading the satellite result">
            <div className="skeleton-block" />
          </div>
        ) : failed ? (
          <p role="alert">
            The satellite result did not load.{" "}
            <button type="button" className="page-link" onClick={findings.retry}>
              Try again
            </button>
          </p>
        ) : (
          <SatelliteSection site={site} detail={detail} finding={finding} />
        )}
      </Section>

      <Section title="What this means">
        <p className="site-meaning">{!waiting && !failed && <Chem text={meaning(finding)} />}</p>
      </Section>

      <Section title="Something wrong?">
        <p>
          If a figure here differs from the register, or you run this site and want to reply, tell us. We fix
          confirmed errors and log them on the{" "}
          <SiteLink className="page-link" href={hrefFor("corrections")}>
            corrections page
          </SiteLink>
          . If the register itself is wrong, the correction has to come from the site, through its national
          authority.
        </p>
        <p>
          <a className="button-secondary" href={disputeHref(site, detail)}>
            Report a mistake
          </a>
        </p>
      </Section>
    </>
  );
}

/** The outcome in a few words, for the top of the page. */
function statusOf(finding: Finding | null, detail: RegisterDetail): string {
  if (finding?.verdict) return VERDICT_LABEL[finding.verdict];
  return noCheckLabel(detail);
}

function showSatellite(e: MouseEvent) {
  e.preventDefault(); // the address stays the one to share
  const section = document.getElementById("satellite");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  section?.querySelector("h2")?.focus({ preventScroll: true });
}

/** One or two plain sentences. They describe the comparison and never the site's conduct. */
function meaning(finding: Finding | null): string {
  if (finding?.observed) {
    switch (finding.verdict) {
      case "consistent":
        return "The reported NOx and our satellite-based estimate agree within the uncertainty. That supports the report without proving it exact, and it says nothing about CO2.";
      case "higher":
        return "Our satellite-based estimate is above the reported NOx by more than the uncertainty. Sources that do not report, a midday reading or an error in our method can all cause that, so this is not a finding of non-compliance.";
      case "lower":
        return "Our satellite-based estimate is below the reported NOx by more than the uncertainty. A midday reading or an error in our method can cause that. It says nothing about CO2.";
      default:
        return "There is a satellite-based estimate, but it cannot be compared with the reported NOx.";
    }
  }
  if (finding?.verdict === "inconclusive") {
    return "The satellite check cannot tell us whether the reported NOx is right or wrong. The figures above are the site's own, as filed in the EU register.";
  }
  return "The figures above are the site's own, as filed in the EU register. Orbyt has not checked them, and having no satellite check says nothing about whether they are right.";
}

function disputeHref(site: RegisterSite, detail: RegisterDetail): string {
  const body = [
    `Site: ${detail.register_name}`,
    `Register ID: ${detail.register_id}`,
    `Page: ${window.location.origin}${sitePath(site)}`,
    "",
    "What is wrong, and what it should say:",
    "",
    "Where the right figure can be found:",
    "",
  ].join("\r\n");
  const subject = `Orbyt Earth: a mistake on ${site.name}`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const GAS_NAME = { nox: "Nitrogen oxides", co2: "Carbon dioxide" } as const;

/** One gas: the latest figure, its year, what it is, and every year as a chart. */
function Reported({ gas, detail }: { gas: "nox" | "co2"; detail: RegisterDetail }) {
  const series = detail[gas];
  const latest = series[series.length - 1];
  const unusual = detail.unusual?.[gas] ?? [];
  const siteLast = Math.max(...[detail.nox, detail.co2, detail.co2_excl_biomass].flatMap((s) => s.map(([y]) => y)));
  const excl = gas === "co2" ? detail.co2_excl_biomass[detail.co2_excl_biomass.length - 1] : undefined;
  const symbol = gas === "nox" ? <Nox /> : <Co2 />;
  return (
    <div className="site-gas">
      <h3>
        {GAS_NAME[gas]} ({symbol})
      </h3>
      {latest ? (
        <>
          <p className="site-number voice-record">
            {tonnesText(latest[1])}
            <span className="unit">t</span>
          </p>
          <p className="record-source">Reported for {latest[0]}</p>
          {latest[0] < siteLast && (
            <p className="site-note">
              The site reported other figures for {siteLast} but not {symbol}. The register does not say why.
            </p>
          )}
          {latest[1] === 0 && (
            <p className="site-note">The register holds a zero for this year. It is not a missing value.</p>
          )}
        </>
      ) : (
        <>
          <p className="site-number site-number-none">Not reported</p>
          <p className="site-note">
            The register has no {gas === "co2" && excl ? "total " : ""}
            {symbol} figure for this site. That does not mean zero: sites under the reporting limit do not have
            to file one.
          </p>
        </>
      )}
      {(latest || excl) && (
        <p className="site-gas-note">
          {gas === "co2" ? <Co2Note /> : "Reported by the site. These gases form when fuel burns."}
        </p>
      )}
      {latest && (
        <p className="site-note">Sites have to report from {gas === "co2" ? "100,000" : "100"} t a year.</p>
      )}
      {latest && (
        <div className="site-chart">
          <YearSeries gas={gas === "nox" ? "NOx" : "CO2"} series={series} lastYear={LAST_YEAR} unusual={unusual} />
          {unusual.length > 0 && <Unusual years={unusual} series={series} />}
        </div>
      )}
      {excl && (
        <p className="site-note">
          The register also has a separate line, <Co2 /> excluding biomass: {tonnesText(excl[1])} t for {excl[0]}.
          It is a different measure and is not added to the total.
          {(detail.unusual?.co2_excl_biomass ?? []).includes(excl[0]) &&
            " This figure stands out from the site's others. It may be real or a slip in the register."}
        </p>
      )}
    </div>
  );
}

/** The pipeline marks a year as too high or too low (register/config.yaml). Which one it is shows
    against the middle of the site's other years. */
function Unusual({ years, series }: { years: readonly number[]; series: RegisterDetail["nox"] }) {
  const value = new Map(series);
  const low = years.filter((year) => {
    const others = series.filter(([y]) => y !== year).map(([, v]) => v).sort((x, y) => x - y);
    return others.length >= 3 && (value.get(year) ?? 0) < others[Math.floor(others.length / 2)];
  });
  const high = years.filter((year) => !low.includes(year));
  const said = (list: readonly number[]) =>
    `The ${list.length === 1 ? "figure" : "figures"} for ${list.join(" and ")} ${list.length === 1 ? "is" : "are"}`;
  return (
    <p className="site-unusual">
      {low.length > 0 && `${said(low)} less than a hundredth of what this site usually reports. `}
      {high.length > 0 &&
        (series.length > 3
          ? `${said(high)} more than ten times what this site usually reports. `
          : `${said(high)} among the highest 1% in its sector, and there are too few other years to compare ${high.length === 1 ? "it" : "them"} with. `)}
      This may be real or a slip in the register. We show what was filed.
    </p>
  );
}

/** Every reported value. The two CO2 lines keep a column each. */
function EveryYear({ detail }: { detail: RegisterDetail }) {
  const columns = [
    { key: "nox", head: <Nox />, values: new Map(detail.nox) },
    { key: "co2", head: <Co2 />, values: new Map(detail.co2) },
    {
      key: "excl",
      head: (
        <>
          <Co2 /> excluding biomass
        </>
      ),
      values: new Map(detail.co2_excl_biomass),
    },
  ].filter((c) => c.values.size > 0);
  const years = [...new Set(columns.flatMap((c) => [...c.values.keys()]))].sort((a, b) => b - a);
  return (
    <details className="site-years">
      <summary>Every year as a table</summary>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">Reported tonnes by year, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  {c.head}, t
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year}>
                <th scope="row">{year}</th>
                {columns.map((c) => {
                  const v = c.values.get(year);
                  return (
                    <td key={c.key}>
                      {v === undefined ? <span className="check-value-none">not reported</span> : decimals(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="site-note">Not reported means the register has no value for that year. It does not mean zero.</p>
    </details>
  );
}

const precise = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
/** The table holds the register's own figure, so small values keep their decimals. */
const decimals = (v: number) => (v < 100 ? precise.format(v) : formatTonnes(v));

function CopyLink({ path }: { path: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2400);
    return () => window.clearTimeout(timer);
  }, [state]);
  const copy = () =>
    navigator.clipboard
      .writeText(`${window.location.origin}${path}`)
      .then(() => setState("copied"))
      .catch(() => setState("failed"));
  return (
    <button type="button" className="button-secondary" onClick={copy}>
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : state === "failed" ? "Could not copy" : "Copy link"}
      </span>
    </button>
  );
}
