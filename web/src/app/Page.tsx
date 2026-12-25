import { lazy, Suspense, useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { NO2_ATTRIBUTION } from "../modules/pollution-hunter/no2";
import type { FindingsState } from "../data/findings";
import { Leaderboard } from "../panels/Leaderboard";
import { CorrectionsBody } from "./CorrectionsBody";
import { STANDING_LINE } from "./credits";
import { DataBody } from "./DataBody";
import { MethodBody } from "./MethodBody";
import { Link } from "./Link";
import type { PageView } from "./route";
import { SiteFooter } from "./SiteFooter";
import { ValidationBody } from "./ValidationBody";

const NearBody = lazy(() => import("../near/NearBody").then((m) => ({ default: m.NearBody })));

// The pages behind the quiet links of the home screen. They are placeholders for now: each says
// what the page will hold and nothing more (AGENTS.md rule 6, no invented numbers). The full
// pages are milestones of their own in PLAN.md section 6: M6.4, M6.7 and M8.3.

export const PAGE_TITLES: Record<PageView, string> = {
  check: "Check a company",
  site: "Site",
  leaderboard: "Leaderboard",
  method: "Method",
  validation: "Validation",
  data: "Data",
  about: "About",
  corrections: "Corrections",
  near: "What's near me",
  crete: "The plume that disappeared",
};

/** The check and site pages and the Crete story lay themselves out, in check/ and crete/. */
type BodyView = Exclude<PageView, "check" | "site" | "crete">;

const BODIES: Record<Exclude<BodyView, "leaderboard">, ReactNode> = {
  method: <MethodBody />,
  validation: <ValidationBody />,
  data: <DataBody />,
  about: (
    <>
      <p>
        Orbyt Earth fact-checks the world from space. We compare what facilities report with what
        satellites measure, and show our working.
      </p>
      <p>
        Each module puts an official record next to a satellite measurement and shows the gap on
        the globe. Pollution Hunter is the first: reported NO<sub>x</sub> emissions next to the
        NO<sub>2</sub> that Sentinel-5P sees. Five more modules are planned.
      </p>
      <p>{STANDING_LINE}</p>
      <h2>Who built it</h2>
      <p>Built by Badr Waqas, Data Science student at National College of Ireland.</p>
      <ul className="page-links">
        <li>
          GitHub:{" "}
          <a className="page-link" href="https://github.com/BadrWaqas" target="_blank" rel="noopener noreferrer">
            github.com/BadrWaqas
          </a>
        </li>
        <li>
          LinkedIn:{" "}
          <a className="page-link" href="https://www.linkedin.com/in/badrw" target="_blank" rel="noopener noreferrer">
            linkedin.com/in/badrw
          </a>
        </li>
      </ul>
      <h2>Data</h2>
      <p>
        Satellite NO<sub>2</sub>: {NO2_ATTRIBUTION}. Reported emissions: EEA Industrial Reporting
        database. Base map: OpenStreetMap contributors, through OpenFreeMap. The Earth from
        orbit: made with Natural Earth. Night lights: NASA Black Marble, from the VIIRS instrument.
      </p>
    </>
  ),
  corrections: <CorrectionsBody />,
  near: (
    <Suspense fallback={null}>
      <NearBody />
    </Suspense>
  ),
};

export function Page({ view, findings }: { view: BodyView; findings: FindingsState }) {
  // Keyboard and screen reader users land on the new page's title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), [view]);

  return (
    <article className="page" data-page={view} key={view}>
      <div className={`page-column${["leaderboard", "method", "near", "validation"].includes(view) ? " page-column-wide" : ""}`}>
        <h1 ref={title} tabIndex={-1} className="page-title">
          {PAGE_TITLES[view]}
        </h1>
        <div className={view === "near" ? "page-body near-page" : "page-body"}>
          {view === "leaderboard" ? <Leaderboard findings={findings} /> : BODIES[view]}
        </div>
        <p className="mt-8 flex flex-wrap items-center gap-2">
          <Link to={view === "near" ? "check" : "module"} className="button-secondary">
            {view === "near" ? "Check a company" : "Explore the globe"}
          </Link>
          <Link to="home" className="text-button nav-link">
            Back to the start
          </Link>
        </p>
        <SiteFooter />
      </div>
    </article>
  );
}
